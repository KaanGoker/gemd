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
  existsSync,
  realpathSync,
  readdirSync,
  openSync,
  closeSync,
  constants,
} from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join, dirname, relative, isAbsolute, sep } from 'node:path';

export class CommitError extends Error {}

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

// Set once by the server: { approve, root, timeoutMs, poll }. onPoll(proposal, dir) is a test seam called at each wait
// step.
/**
 * @param {Record<string, any>} [opts]
 */
export function configure(opts = {}) {
  Object.assign(state, { approve: false, timeoutMs: 120000, poll: 150, tool: '', onPoll: null, ...opts });
  state.dir = state.approve ? approvalsDir(state.root) : '';
}
/**
 * @param {any} name
 */
export const setTool = name => {
  state.tool = name;
};
/**
 * @returns {boolean}
 */
export const approving = () => state.approve;

const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const slice = (s, n = 4000) => (s.length > n ? s.slice(0, n) + '\n... (cut)' : s);

// The changed part of a text, whole lines with `ctx` lines around: { start (1-based line), before, after }.
/**
 * @param {any} before
 * @param {any} after
 * @param {number} [ctx=2]
 * @returns {{ added: number; removed: number; start: number; before: any; after: any; }}
 */
export function changedRange(before, after, ctx = 2) {
  const a = before.split('\n'),
    b = after.split('\n');
  let p = 0;
  while (p < a.length && p < b.length && a[p] === b[p]) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  const from = Math.max(0, p - ctx);
  return {
    added: b.length - p - s,
    removed: a.length - p - s,
    start: from + 1,
    before: slice(a.slice(from, a.length - s + Math.min(ctx, s)).join('\n')),
    after: slice(b.slice(from, b.length - s + Math.min(ctx, s)).join('\n')),
  };
}

// A proposal for ops [{path, abs, before (text or null: new file), after (text or null: delete)}].
/**
 * @param {any} ops
 * @param {any} tool
 * @param {any} timeoutMs
 * @param {string} [id]
 * @returns {object}
 */
export function proposal(ops, tool, timeoutMs, id = `${Date.now()}-${randomBytes(3).toString('hex')}`) {
  const changes = ops.map(o => {
    const op = o.before === null ? 'create' : o.after === null ? 'delete' : 'edit';
    const r = changedRange(o.before ?? '', o.after ?? '');
    return { path: o.path, op, start: r.start, added: r.added, removed: r.removed, before: r.before, after: r.after };
  });
  const one = changes.length === 1 ? changes[0] : null;
  const summary = one
    ? `${tool}: ${one.op === 'edit' ? `+${one.added} -${one.removed} lines` : one.op}`
    : `${tool}: ${changes.length} files`;
  return { id, tool, vault: state.root, summary, created: Date.now(), timeoutMs, changes };
}

const current = abs => {
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
};

const inside = (root, p) => {
  const r = relative(realpathSync(root), p);
  return r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r);
};

// A new file is created exclusively (it fails when anything, a symlink too, is already there), in a folder
// that is checked to be inside the vault after it was made. An op's `root` is the vault folder.
function put(op) {
  if (op.after === null) {
    if (existsSync(op.abs)) unlinkSync(op.abs);
    return;
  }
  if (op.before !== null) {
    writeFileSync(op.abs, op.after);
    return;
  }
  mkdirSync(dirname(op.abs), { recursive: true });
  if (op.root && !inside(op.root, realpathSync(dirname(op.abs))))
    throw new CommitError(`${op.path} would be written outside the vault. Nothing was written.`);
  let fd;
  try {
    fd = openSync(
      op.abs,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW || 0),
      0o666,
    );
  } catch (e) {
    throw new CommitError(
      e.code === 'EEXIST' || e.code === 'ELOOP'
        ? `${op.path} already exists (or is a symlink). Nothing was written.`
        : `${op.path} could not be created: ${e.message}`,
    );
  }
  try {
    writeFileSync(fd, op.after);
  } finally {
    closeSync(fd);
  }
}

// Write the ops (or get them approved first). Returns nothing; throws CommitError when not written.
/**
 * @param {any} ops
 */
export function commit(ops) {
  ops = ops.filter(o => o.before !== o.after);
  if (!ops.length) return;
  if (!state.approve) {
    ops.forEach(put);
    return;
  }
  const p = proposal(ops, state.tool || 'edit', state.timeoutMs);
  mkdirSync(state.dir, { recursive: true });
  const json = join(state.dir, p.id + '.json'),
    decision = join(state.dir, p.id + '.decision');
  const tmp = json + '.tmp';
  writeFileSync(tmp, JSON.stringify(p, null, 2));
  renameSync(tmp, json);
  const end = Date.now() + state.timeoutMs;
  let answer = '';
  try {
    while (Date.now() < end) {
      const d = current(decision);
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
      'Kaan rejected this edit. Nothing was written. Do not retry the same edit; ask what to change.',
    );
  if (answer !== 'approve')
    throw new CommitError(
      `No answer in ${Math.max(1, Math.round(state.timeoutMs / 1000))} s, nothing was written. The person has to have a VS Code window with Gemd open on this vault; try again when they are there.`,
    );
  for (const o of ops)
    if (current(o.abs) !== o.before)
      throw new CommitError(
        `${o.path} changed while the edit waited for approval. Nothing was written; read the note again and retry.`,
      );
  ops.forEach(put);
}

// Proposals waiting in `dir`, oldest first (what the VS Code side lists).
/**
 * @param {any} dir
 * @returns {any[]}
 */
export function pending(dir) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const n of names.filter(n => n.endsWith('.json'))) {
    try {
      out.push(JSON.parse(readFileSync(join(dir, n), 'utf8')));
    } catch {
      /* half written */
    }
  }
  return out.sort((a, b) => a.created - b.created);
}

/**
 * @param {any} dir
 * @param {any} id
 * @param {any} answer
 */
export function decide(dir, id, answer) {
  if (!/^[\w-]+$/.test(id) || !['approve', 'reject'].includes(answer)) throw new Error('bad decision');
  writeFileSync(join(dir, id + '.decision'), answer);
}
