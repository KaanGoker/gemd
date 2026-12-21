// @ts-check
// The one place where the MCP server writes files. Normally an op is written at once.
// With approval on, an op becomes a proposal file outside the vault
// (`~/.gemd/approvals/<sha1 of the vault>/<id>.json`); a person answers with `<id>.decision` ("approve" or "reject");
// on approve the same edit is applied if the files still hold what the proposal saw.
// The wait is synchronous, so every tool stays a plain function.
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
  renameSync,
  lstatSync,
  realpathSync,
  readdirSync,
  openSync,
  closeSync,
  ftruncateSync,
  constants,
} from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join, dirname, basename, relative, isAbsolute, sep } from 'node:path';
import { makePrivate, notPrivate, readOwn, writeOwn } from './privateDir.mjs';
import { realOrParent, rel, visible } from './files.mjs';

export class CommitError extends Error {}

/**
 * @typedef {object} CommitState
 * @property {boolean} approve
 * @property {string} root
 * @property {number} timeoutMs
 * @property {string} dir The approvals folder of this vault.
 * @property {number} poll Milliseconds between two looks for an answer.
 * @property {string} tool The tool that is running, named in the proposal.
 * @property {((proposal: Proposal, dir: string) => void) | null} onPoll
 */

/** @type {CommitState} */
const state = { approve: false, root: '', timeoutMs: 120000, dir: '', poll: 150, tool: '', onPoll: null };

/**
 * @param {string} root
 * @param {string} [base]
 * @returns {string}
 */
export const approvalsDir = (root, base = process.env.GEMD_APPROVALS_DIR || join(homedir(), '.gemd', 'approvals')) => {
  let real = root;
  try {
    real = realpathSync(root);
  } catch {
    /* keep as given */
  }
  return join(base, createHash('sha1').update(real).digest('hex'));
};

/**
 * Set once by the server. `onPoll(proposal, dir)` is a test seam called at each wait step.
 * @param {Partial<Pick<CommitState, 'approve' | 'root' | 'timeoutMs' | 'poll' | 'onPoll'>>} [opts]
 */
export function configure(opts = {}) {
  Object.assign(state, { approve: false, root: '', timeoutMs: 120000, poll: 150, tool: '', onPoll: null, ...opts });
  state.dir = state.approve ? approvalsDir(state.root) : '';
}
/**
 * @param {string} name
 */
export const setTool = name => {
  state.tool = name;
};
/**
 * @returns {boolean}
 */
export const approving = () => state.approve;

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// How much of one side of a change a proposal holds; a person approves what they see, so a
// proposal with a cut is refused.
const SHOWN = 500000;
const slice = s => (s.length > SHOWN ? s.slice(0, SHOWN) + '\n... (cut)' : s);

/**
 * The changed part of a text, whole lines with `ctx` lines around; `start` is the first line, 1-based.
 * @param {string} before
 * @param {string} after
 * @param {number} [ctx=2]
 * @returns {{ added: number; removed: number; start: number; before: string; after: string; }}
 */
export function changedRange(before, after, ctx = 2) {
  const was = before.split('\n'),
    now = after.split('\n');
  let head = 0;
  while (head < was.length && head < now.length && was[head] === now[head]) head++;
  let tail = 0;
  const room = Math.min(was.length, now.length) - head;
  while (tail < room && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail++;
  const from = Math.max(0, head - ctx);
  return {
    added: now.length - head - tail,
    removed: was.length - head - tail,
    start: from + 1,
    before: slice(was.slice(from, was.length - tail + Math.min(ctx, tail)).join('\n')),
    after: slice(now.slice(from, now.length - tail + Math.min(ctx, tail)).join('\n')),
  };
}

/**
 * A proposal for ops.
 * @param {Op[]} ops
 * @param {string} tool
 * @param {number} timeoutMs
 * @param {string} [id]
 * @returns {Proposal}
 */
export function proposal(ops, tool, timeoutMs, id = `${Date.now()}-${randomBytes(16).toString('hex')}`) {
  let cut = false;
  /** @type {ProposalChange[]} */
  const changes = ops.map(({ path, before, after }) => {
    const op = before === null ? 'create' : after === null ? 'delete' : 'edit';
    const range = changedRange(before ?? '', after ?? '');
    cut ||= range.before.length > SHOWN || range.after.length > SHOWN;
    return { path, op, ...range };
  });
  const one = changes.length === 1 ? changes[0] : null;
  const summary = one
    ? `${tool}: ${one.op === 'edit' ? `+${one.added} -${one.removed} lines` : one.op}`
    : `${tool}: ${changes.length} files`;
  return { id, tool, vault: state.root, summary, created: Date.now(), timeoutMs, cut: cut || undefined, changes };
}

const exists = abs => {
  try {
    return !!lstatSync(abs);
  } catch {
    return false;
  }
};

const inside = (root, p) => {
  const r = relative(realpathSync(root), p);
  return r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r);
};

// The real path of an existing file, checked again at the moment of the write: the tools checked the path earlier, and
// a file or folder may have become a symlink out of the vault since.
function realTarget(op, root) {
  let real;
  try {
    // A delete removes the name itself, so only its folder is followed.
    real = op.after === null ? join(realpathSync(dirname(op.abs)), basename(op.abs)) : realpathSync(op.abs);
  } catch {
    throw new CommitError(`${op.path} is gone. Nothing was written; read the note again and retry.`);
  }
  if (root && !inside(root, real)) throw new CommitError(`${op.path} is outside the vault. Nothing was written.`);
  if (root && !visible(rel(realpathSync(root), real)))
    throw new CommitError(`${op.path} does not lead to a note of this vault. Nothing was written.`);
  return real;
}

// Every file still holds what the edit was made from, checked for all of them before the first write.
function check(op, root) {
  if (op.before === null) {
    if (exists(op.abs)) throw new CommitError(`${op.path} already exists (or is a symlink). Nothing was written.`);
    return;
  }
  const raw = readFileSync(realTarget(op, root));
  if (raw.toString('utf8') !== op.before)
    throw new CommitError(
      `${op.path} changed while the edit waited${state.approve ? ' for approval' : ''}. Nothing was written; read the note again and retry.`,
    );
  if (op.after !== null && !raw.equals(Buffer.from(op.before, 'utf8')))
    throw new CommitError(`${op.path} is not valid UTF-8 text, an edit would damage it. Nothing was written.`);
}

// A new file is created exclusively (it fails when anything, a symlink too, is already there), in a folder
// that is checked to be inside the vault after it was made. An op's `root` is the vault folder.
function put(op, root) {
  const { O_WRONLY, O_CREAT, O_EXCL, O_NOFOLLOW = 0 } = constants;
  if (op.after === null) return unlinkSync(realTarget(op, root));
  let fd;
  // Emptied after it is open: Windows refuses to open an existing file for writing with O_TRUNC alone.
  if (op.before !== null) fd = openSync(realTarget(op, root), O_WRONLY | O_NOFOLLOW);
  else {
    mkdirSync(dirname(op.abs), { recursive: true });
    if (root && !inside(root, realpathSync(dirname(op.abs))))
      throw new CommitError(`${op.path} would be written outside the vault. Nothing was written.`);
    try {
      fd = openSync(op.abs, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o666);
    } catch (e) {
      throw new CommitError(
        e.code === 'EEXIST' || e.code === 'ELOOP'
          ? `${op.path} already exists (or is a symlink). Nothing was written.`
          : `${op.path} could not be created: ${e.message}`,
      );
    }
  }
  try {
    if (op.before !== null) ftruncateSync(fd, 0);
    writeFileSync(fd, op.after);
  } finally {
    closeSync(fd);
  }
}

// A new file must be a note in an open folder, by its name and by where its folder really is. The place can come from a
// setting of the vault (the daily note folder), so `.claude` or `.obsidian` there must not become a way in.
function checkNew(op, root) {
  const folder = realOrParent(dirname(op.abs)),
    place = rel(realpathSync(root), folder);
  if (!inside(root, folder)) throw new CommitError(`${op.path} would be written outside the vault. Nothing was written.`);
  if (!visible(rel(root, op.abs)) || (place && !visible(`${place}/x.md`)))
    throw new CommitError(`${op.path} is not a place for a note: only .md files outside dot folders. Nothing was written.`);
}

// Check every op, then write them in order.
function write(ops) {
  for (const o of ops) check(o, o.root || state.root);
  for (const o of ops) put(o, o.root || state.root);
}

/**
 * Write the ops (or get them approved first). Returns nothing; throws CommitError when not written.
 * @param {Op[]} ops
 */
export function commit(ops) {
  ops = ops.filter(o => o.before !== o.after);
  if (!ops.length) return;
  for (const o of ops) {
    const root = o.root || state.root;
    if (root && o.before === null) checkNew(o, root);
  }
  if (!state.approve) return write(ops);
  const p = proposal(ops, state.tool || 'edit', state.timeoutMs);
  if (p.cut)
    throw new CommitError(
      'This edit is too large to show for approval. Nothing was written; split it into smaller edits.',
    );
  const bad = makePrivate(state.dir);
  if (bad) throw new CommitError(`The approvals folder cannot be used: ${bad}. Nothing was written.`);
  const json = join(state.dir, p.id + '.json'),
    decision = join(state.dir, p.id + '.decision');
  const tmp = json + '.tmp';
  writeOwn(tmp, JSON.stringify(p, null, 2));
  renameSync(tmp, json);
  const end = Date.now() + state.timeoutMs;
  let answer = '';
  try {
    while (Date.now() < end) {
      const d = readOwn(decision);
      if (d !== null && d.trim()) {
        answer = d.trim().toLowerCase();
        break;
      }
      if (state.onPoll) state.onPoll(p, state.dir);
      sleep(state.poll);
    }
  } finally {
    for (const f of [json, decision, tmp]) {
      try {
        unlinkSync(f);
      } catch {
        /* gone */
      }
    }
  }
  if (answer === 'reject')
    throw new CommitError(
      'The person rejected this edit. Nothing was written. Do not retry the same edit; ask what to change.',
    );
  if (answer !== 'approve')
    throw new CommitError(
      `No answer in ${Math.max(1, Math.round(state.timeoutMs / 1000))} s, nothing was written. The person has to have a VS Code window with Gemd open on this vault; try again when they are there.`,
    );
  write(ops);
}

const ID = /^[\w-]+$/;
const valid = p =>
  !!p &&
  !p.cut && // a person must never approve text they were not shown
  ID.test(p.id) &&
  Array.isArray(p.changes) &&
  p.changes.length > 0 &&
  p.changes.every(c => ['path', 'op', 'before', 'after'].every(k => typeof c?.[k] === 'string'));

/**
 * Proposals waiting in `dir`, oldest first (what the VS Code side lists).
 * @param {string} dir
 * @returns {Proposal[]}
 */
export function pending(dir) {
  let names;
  if (notPrivate(dir)) return [];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const n of names.filter(n => n.endsWith('.json'))) {
    try {
      const p = JSON.parse(readOwn(join(dir, n)));
      if (valid(p) && p.id + '.json' === n) out.push(p);
    } catch {
      /* half written */
    }
  }
  return out.sort((a, b) => a.created - b.created);
}

/**
 * @param {string} dir
 * @param {string} id
 * @param {string} answer `approve` or `reject`
 */
export function decide(dir, id, answer) {
  if (!ID.test(id) || !['approve', 'reject'].includes(answer)) throw new Error('bad decision');
  const bad = notPrivate(dir);
  if (bad) throw new Error(bad);
  try {
    writeOwn(join(dir, id + '.decision'), answer);
  } catch (e) {
    if (e.code !== 'EEXIST') throw e; // answered already, in another window
  }
}
