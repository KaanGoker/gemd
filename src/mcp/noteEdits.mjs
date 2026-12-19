// @ts-check
// Edits of a note body: create, append, replace a section, insert after a line, replace text, rename with its links.
// Every edit is a list of {from, to, insert} on the note text, so only the touched bytes change.
import * as V from '../core/vault.mjs';
import { fail, findNote, locate, notes } from './files.mjs';
import { Doc, isFile, norm, open, plain, readRaw, save } from './doc.mjs';
import { headings } from '../core/headings.mjs';
import { join, relative } from 'node:path';
import { isKanban } from '../core/kanban.mjs';
import { commit } from './commit.mjs';
import { readFileSync, readdirSync } from 'node:fs';

const LIST = /^\s*([-*+]|\d+[.)])\s/;

// A heading of the note by its text; "## Goal" also pins the level. Its section runs to the next heading of the same or
// a higher level.
function findHeading(doc, ref) {
  if (typeof ref !== 'string' || !ref.trim()) fail('heading is required.');
  const m = /^(#{1,6})\s+(.*)$/.exec(ref.trim()),
    level = m ? m[1].length : 0,
    want = plain(m ? m[2] : ref);
  const all = headings(doc.text);
  const hits = all.filter(h => plain(h.text) === want && (!level || h.level === level));
  const list = all.map(h => `${'#'.repeat(h.level)} ${h.text} (line ${h.line})`).join('; ') || 'none';
  if (!hits.length) fail(`No heading "${ref.trim()}". Headings: ${list}.`);
  if (hits.length > 1)
    fail(
      `More than one heading matches "${ref.trim()}": ${hits.map(h => `line ${h.line}`).join(', ')}. Add the level ("${'#'.repeat(hits[0].level)} ${ref.trim().replace(/^#+\s*/, '')}") or pick one of them: ${list}.`,
    );
  const h = hits[0],
    i = h.line - 1,
    nextH = all.find(x => x.line - 1 > i && x.level <= h.level);
  return { i, level: h.level, end: nextH ? nextH.line - 1 : doc.ls.length };
}

/**
 * One change that puts `text` at the end of the note, or at the end of the section under `heading`.
 * @param {Doc} doc
 * @param {string} text
 * @param {string} [heading]
 * @returns {{ change: Change; line: number; }}
 */
export function appendChange(doc, text, heading) {
  const t = norm(text).replace(/\n+$/, '');
  if (!t.trim()) fail('text is empty.');
  let at, prev, prefix;
  if (heading) {
    const h = findHeading(doc, heading);
    let k = h.end - 1;
    while (k > h.i && doc.ls[k].trim() === '') k--;
    at = doc.next(k);
    prev = doc.ls[k];
    prefix = !doc.hasBreak(k);
  } else {
    at = doc.text.length;
    prev = doc.ls.length ? doc.ls[doc.ls.length - 1] : '';
    prefix = doc.text !== '' && !doc.text.endsWith('\n');
  }
  const blank = prev.trim() !== '' && !t.startsWith('\n') && !(LIST.test(prev) && LIST.test(t));
  const lineNo = doc.text.slice(0, at).split('\n').length + (prefix ? 1 : 0) + (blank ? 1 : 0);
  return { change: { from: at, to: at, insert: (prefix ? '\n' : '') + (blank ? '\n' : '') + t + '\n' }, line: lineNo };
}

// ---- notes ----

const NOTE_EXT = /\.[A-Za-z][A-Za-z0-9]{0,7}$/;

// A new note path as a clean vault path ending in `.md`.
function newPath(p, what = 'path') {
  if (typeof p !== 'string' || !p.trim()) fail(`${what} is required.`);
  let s = p.trim();
  if (NOTE_EXT.test(s) && !/\.md$/i.test(s))
    fail(
      `${s} is not a Markdown note. Gemd tools only handle .md files: leave the extension off or end ${what} with .md.`,
    );
  if (!/\.md$/i.test(s)) s += '.md';
  const v = V.inVault(s);
  if (!v || v.endsWith('/.md') || v === '.md') fail(`${p} is not a valid note path inside the vault.`);
  if (v.split('/').some(x => x.startsWith('.')))
    fail(`${p} is in a hidden (dot) folder or has a dot name; Gemd tools skip those.`);
  if (/[:*?"<>|\0]/.test(v)) fail(`${p} has a character a file name cannot hold (: * ? " < > |).`);
  return v;
}

/**
 * locate() already checks the nearest existing folder and refuses broken symlinks; kept for the call sites.
 * @param {string} root
 * @param {string} abs
 * @returns {string}
 */
export const guardNew = (root, abs) => locate(root, relative(root, abs));

/**
 * @param {string} root
 * @returns {Map<string, string>}
 */
export const lowerIndex = root => new Map(notes(root).map(n => [n.toLowerCase(), n]));

/**
 * @param {string} root
 * @param {{ path?: unknown, content?: unknown, overwrite?: boolean }} [options]
 * @returns {{ path: string; created: boolean; overwritten: boolean; }}
 */
export function createNote(root, { path, content = '', overwrite = false } = {}) {
  const p = newPath(path),
    abs = locate(root, p);
  guardNew(root, abs);
  const hit = lowerIndex(root).get(p.toLowerCase());
  const exists = isFile(abs) ? p : hit;
  if (exists && !overwrite)
    fail(
      `${exists} already exists. Nothing was written. Use append_to_note, replace_section or insert_after_line to change it, or pass overwrite=true to replace it whole.`,
    );
  const target = exists || p,
    tabs = locate(root, target);
  const old = exists ? readRaw(tabs) : null;
  if (old !== null && isKanban(old.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')))
    fail(`${exists} is a Kanban board; it is never replaced whole. Use the board tools to change it.`);
  let body = String(content ?? '');
  if (body && !body.endsWith('\n')) body += '\n';
  commit([{ path: target, abs: tabs, root, before: old, after: body }]);
  return { path: target, created: !exists, overwritten: !!exists };
}

/**
 * @param {string} root
 * @param {{ path?: unknown, text?: string, heading?: string }} [options]
 * @returns {{ path: string; line: number; heading: string | undefined; }}
 */
export function appendToNote(root, { path, text, heading } = {}) {
  const n = open(root, path),
    { change, line } = appendChange(n.doc, text, heading);
  save(n, [change]);
  return { path: n.path, line, heading: heading || undefined };
}

const hasHeadingAtOrAbove = (body, level) => headings(body).some(h => h.level <= level);

/**
 * @param {string} root
 * @param {{ path?: unknown, heading?: unknown, new_body?: unknown }} [options]
 * @returns {Record<string, unknown>}
 */
export function replaceSection(root, { path, heading, new_body } = {}) {
  if (typeof new_body !== 'string') fail('new_body is required (use "" to empty the section).');
  const n = open(root, path),
    d = n.doc,
    h = findHeading(d, heading);
  const b = norm(new_body).replace(/^\n+/, '').replace(/\n+$/, '');
  if (hasHeadingAtOrAbove(b, h.level))
    fail(
      `new_body has a heading of level ${h.level} or higher, which would end the section. Use a deeper heading, or change the other section with its own call.`,
    );
  let first = h.i + 1;
  while (first < h.end && d.ls[first].trim() === '') first++;
  let change;
  if (first < h.end) {
    let last = h.end - 1;
    while (d.ls[last].trim() === '') last--;
    change = { from: d.starts[first], to: d.starts[last] + d.ls[last].length, insert: b };
  } else {
    if (!b) return { path: n.path, heading: d.ls[h.i], changed: false };
    const prefix = !d.hasBreak(h.i),
      at = d.next(h.i);
    change = {
      from: at,
      to: at,
      insert: (prefix ? '\n' : '') + '\n' + b + '\n' + (h.end - h.i - 1 === 0 && h.end < d.ls.length ? '\n' : ''),
    };
  }
  const changed = save(n, [change]);
  return { path: n.path, heading: d.ls[h.i], line: h.i + 1, changed };
}

/**
 * @param {string} root
 * @param {{ path?: unknown, anchor?: unknown, text?: string }} [options]
 * @returns {{ path: string; after_line: number; line: number; }}
 */
export function insertAfterLine(root, { path, anchor, text } = {}) {
  if (typeof anchor !== 'string' || !anchor.trim()) fail('anchor is required: text of one existing line.');
  if (/\n/.test(norm(anchor).trim())) fail('anchor must be inside one line. Use replace_text for text across lines.');
  const t = norm(text).replace(/\n+$/, '');
  if (!t) fail('text is empty.');
  const n = open(root, path),
    d = n.doc,
    a = norm(anchor).trim();
  const exact = d.ls.map((l, i) => [l, i]).filter(([l]) => l.trim() === a);
  const hits = exact.length === 1 ? exact : d.ls.map((l, i) => [l, i]).filter(([l]) => l.includes(a));
  if (!hits.length)
    fail(`Anchor "${a}" is not in ${n.path}. Check the exact text with read_note (case and spaces count).`);
  if (hits.length > 1)
    fail(
      `Anchor "${a}" is on ${hits.length} lines (${hits
        .slice(0, 5)
        .map(([l, i]) => `line ${i + 1}: ${l.trim().slice(0, 60)}`)
        .join('; ')}). Use a longer anchor that matches only one line.`,
    );
  const i = hits[0][1],
    at = d.next(i);
  save(n, [{ from: at, to: at, insert: (d.hasBreak(i) ? '' : '\n') + t + '\n' }]);
  return { path: n.path, after_line: i + 1, line: i + 2 };
}

/**
 * @param {string} root
 * @param {{ path?: unknown, old_text?: unknown, new_text?: unknown }} [options]
 * @returns {{ path: string; line: number; changed: boolean; }}
 */
export function replaceText(root, { path, old_text, new_text } = {}) {
  if (typeof old_text !== 'string' || !old_text) fail('old_text is required: the exact text to replace.');
  if (typeof new_text !== 'string') fail('new_text is required (use "" to delete the text).');
  const n = open(root, path),
    t = n.doc.text,
    o = norm(old_text);
  const at = [];
  for (let i = t.indexOf(o); i >= 0; i = t.indexOf(o, i + o.length)) at.push(i);
  if (!at.length)
    fail(`old_text is not in ${n.path}. Check the exact text with read_note (case, spaces and line breaks count).`);
  if (at.length > 1)
    fail(
      `old_text appears ${at.length} times (lines ${at
        .slice(0, 6)
        .map(i => t.slice(0, i).split('\n').length)
        .join(', ')}). Add surrounding words so it matches once.`,
    );
  const changed = save(n, [{ from: at[0], to: at[0] + o.length, insert: norm(new_text) }]);
  return { path: n.path, line: t.slice(0, at[0]).split('\n').length, changed };
}

// ---- rename with links ----

const SKIP = new Set(['node_modules', 'venv', '.venv', '__pycache__', 'site-packages']);

function allFiles(root, dir = '') {
  let es;
  try {
    es = readdirSync(join(root, dir), { withFileTypes: true });
  } catch {
    return [];
  }
  return es.flatMap(e => {
    if (e.name.startsWith('.') || SKIP.has(e.name)) return [];
    const r = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? allFiles(root, r) : e.isFile() ? [r] : [];
  });
}

/**
 * @param {string} root
 * @param {string} p
 * @returns {Record<string, any>} the parsed file, `{}` when it is missing or not an object
 */
export const readJson = (root, p) => {
  try {
    return JSON.parse(readFileSync(join(root, p), 'utf8')) || {};
  } catch {
    return {};
  }
};

/**
 * @param {string} root
 * @param {{ path?: unknown, new_path?: unknown }} [options]
 * @returns {Record<string, unknown>}
 */
export function renameNote(root, { path, new_path } = {}) {
  const note = findNote(root, path),
    old = note.path;
  let want = typeof new_path === 'string' ? new_path.trim() : '';
  if (want && !want.includes('/') && old.includes('/')) want = old.slice(0, old.lastIndexOf('/') + 1) + want;
  const np = newPath(want, 'new_path');
  if (np === old) fail(`${old} already has that path.`);
  const clash = lowerIndex(root).get(np.toLowerCase());
  if (clash && clash.toLowerCase() !== old.toLowerCase()) fail(`${clash} already exists. Pick another new_path.`);
  const newAbs = locate(root, np);
  guardNew(root, newAbs);
  const all = allFiles(root),
    moved = new Map([[old, np]]);
  const before = new V.VaultIndex(all),
    after = new V.VaultIndex(all.map(p => (p === old ? np : p)));
  const format = readJson(root, '.obsidian/app.json').newLinkFormat || 'shortest';
  const base = old
      .slice(old.lastIndexOf('/') + 1)
      .replace(/\.md$/i, '')
      .toLowerCase(),
    enc = encodeURI(base).toLowerCase();
  const ops = [],
    files = [];
  let links = 0,
    oldOp = null;
  for (const p of all.filter(f => /\.md$/i.test(f))) {
    const abs = join(root, p),
      raw = readRaw(abs),
      doc = new Doc(raw),
      low = doc.text.toLowerCase();
    if (p !== old && !low.includes(base) && !low.includes(enc)) continue;
    const dst = p === old ? np : p;
    let [, , edits] = V.relink(doc.text, p, dst, before, after, moved, { format });
    const stop = doc.text.indexOf('\n%% kanban:settings');
    if (stop !== -1) edits = edits.filter(e => e.to <= stop + 1);
    const next = edits.length ? doc.apply(edits) : raw;
    if (p === old) {
      oldOp = { raw, next };
      if (edits.length) {
        links += edits.length;
        files.push({ path: np, links: edits.length });
      }
      continue;
    }
    if (!edits.length) continue;
    links += edits.length;
    files.push({ path: p, links: edits.length });
    ops.push({ path: p, abs, before: raw, after: next });
  }
  ops.push(
    { path: np, abs: newAbs, root, before: null, after: oldOp.next },
    { path: old, abs: note.abs, before: oldOp.raw, after: null },
  );
  commit(ops);
  return { from: old, to: np, links_updated: links, files_updated: files };
}
