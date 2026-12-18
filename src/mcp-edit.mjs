// More tools of the Gemd MCP server: precise edits of notes, properties, tasks and the daily note.
// Every edit is a list of {from, to, insert} on the note text, so only the touched bytes change.
// Only `.md` files inside the vault are ever written; the `%% kanban:settings` block is never touched.
import { readFileSync, readdirSync, statSync, existsSync, realpathSync } from 'node:fs';
import { join, dirname, relative, isAbsolute, sep } from 'node:path';
import * as K from './kanban.mjs';
import * as V from './vault.mjs';
import { headings } from './headings.mjs';
import { hiddenLines } from './links.mjs';
import { sortTasks } from './tasksort.mjs';
import { commit } from './mcp-commit.mjs';
import { TOOLS, fail, findNote, findCard, load, write, lanePath, notes, locate, str, RW, RO, BOARD, CARD } from './mcp-tools.mjs';

// A note as the edits see it: `\n` text, offsets mapped back to the raw file (BOM, `\r\n`).
export class Doc {
  constructor(raw) {
    this.raw = raw;
    this.bom = raw.startsWith('\uFEFF') ? 1 : 0;
    const body = raw.slice(this.bom);
    this.text = body.replace(/\r\n/g, '\n');
    this.crs = [];
    for (let i = 0, n = 0; i < body.length; i++) if (body[i] === '\r' && body[i + 1] === '\n') this.crs.push(i - n++);
    this.eol = this.crs.length * 2 > (this.text.match(/\n/g) || []).length ? '\r\n' : '\n';
    this.ls = this.text === '' ? [] : this.text.split('\n');
    if (this.text.endsWith('\n')) this.ls.pop();
    this.starts = [];
    for (let p = 0, i = 0; i < this.ls.length; i++) { this.starts.push(p); p += this.ls[i].length + 1; }
  }
  at(n) { let lo = 0, hi = this.crs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (this.crs[m] < n) lo = m + 1; else hi = m; } return n + this.bom + lo; }
  // The raw file with `changes` applied (new `\n` become the file's own line end).
  apply(changes) {
    return K.apply(this.raw, changes.map(c => ({ from: this.at(c.from), to: this.at(c.to), insert: c.insert.replace(/\n/g, this.eol) })));
  }
  // Offset after line i's line break (the end of the text for a last line without one).
  next(i) { return Math.min(this.starts[i] + this.ls[i].length + 1, this.text.length); }
  hasBreak(i) { return this.starts[i] + this.ls[i].length < this.text.length; }
}

const norm = s => String(s ?? '').replace(/\r\n?/g, '\n');
const BOARD_HINT = 'Use read_board, add_card, move_card, set_card_done, set_card_date or add_subtask for boards.';
const readRaw = abs => readFileSync(abs, 'utf8');
const isFile = abs => { try { return statSync(abs).isFile(); } catch { return false; } };
const isDir = abs => { try { return statSync(abs).isDirectory(); } catch { return false; } };

// Open a note for a text edit; boards are refused unless `board` is true.
function open(root, ref, board = false) {
  const n = findNote(root, ref), raw = readRaw(n.abs), doc = new Doc(raw);
  if (!board && K.isKanban(doc.text)) fail(`${n.path} is a Kanban board, its file is not edited as text. ${BOARD_HINT}`);
  return { ...n, doc };
}
const save = (n, changes) => {
  const after = n.doc.apply(changes);
  commit([{ path: n.path, abs: n.abs, before: n.doc.raw, after }]);
  return after !== n.doc.raw;
};

const plain = s => s.replace(/[*_`=~[\]]/g, '').trim().toLowerCase();
const LIST = /^\s*([-*+]|\d+[.)])\s/;

// A heading of the note by its text; "## Goal" also pins the level. Its section runs to the next heading of the same or a higher level.
function findHeading(doc, ref) {
  if (typeof ref !== 'string' || !ref.trim()) fail('heading is required.');
  const m = /^(#{1,6})\s+(.*)$/.exec(ref.trim()), level = m ? m[1].length : 0, want = plain(m ? m[2] : ref);
  const all = headings(doc.text);
  const hits = all.filter(h => plain(h.text) === want && (!level || h.level === level));
  const list = all.map(h => `${'#'.repeat(h.level)} ${h.text} (line ${h.line})`).join('; ') || 'none';
  if (!hits.length) fail(`No heading "${ref.trim()}". Headings: ${list}.`);
  if (hits.length > 1) fail(`More than one heading matches "${ref.trim()}": ${hits.map(h => `line ${h.line}`).join(', ')}. Add the level ("${'#'.repeat(hits[0].level)} ${ref.trim().replace(/^#+\s*/, '')}") or pick one of them: ${list}.`);
  const h = hits[0], i = h.line - 1, nextH = all.find(x => x.line - 1 > i && x.level <= h.level);
  return { i, level: h.level, end: nextH ? nextH.line - 1 : doc.ls.length };
}

// One change that puts `text` at the end of the note, or at the end of the section under `heading`.
function appendChange(doc, text, heading) {
  const t = norm(text).replace(/\n+$/, '');
  if (!t.trim()) fail('text is empty.');
  let at, prev, prefix;
  if (heading) {
    const h = findHeading(doc, heading);
    let k = h.end - 1;
    while (k > h.i && doc.ls[k].trim() === '') k--;
    at = doc.next(k); prev = doc.ls[k]; prefix = !doc.hasBreak(k);
  } else {
    at = doc.text.length; prev = doc.ls.length ? doc.ls[doc.ls.length - 1] : '';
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
  if (NOTE_EXT.test(s) && !/\.md$/i.test(s)) fail(`${s} is not a Markdown note. Gemd tools only handle .md files: leave the extension off or end ${what} with .md.`);
  if (!/\.md$/i.test(s)) s += '.md';
  const v = V.inVault(s);
  if (!v || v.endsWith('/.md') || v === '.md') fail(`${p} is not a valid note path inside the vault.`);
  if (v.split('/').some(x => x.startsWith('.'))) fail(`${p} is in a hidden (dot) folder or has a dot name; Gemd tools skip those.`);
  if (/[:*?"<>|\0]/.test(v)) fail(`${p} has a character a file name cannot hold (: * ? " < > |).`);
  return v;
}
// locate() already checks the nearest existing folder and refuses broken symlinks; kept for the call sites.
const guardNew = (root, abs) => locate(root, relative(root, abs));
const lowerIndex = root => new Map(notes(root).map(n => [n.toLowerCase(), n]));

export function createNote(root, { path, content = '', overwrite = false } = {}) {
  const p = newPath(path), abs = locate(root, p);
  guardNew(root, abs);
  const hit = lowerIndex(root).get(p.toLowerCase());
  const exists = isFile(abs) ? p : hit;
  if (exists && !overwrite) fail(`${exists} already exists. Nothing was written. Use append_to_note, replace_section or insert_after_line to change it, or pass overwrite=true to replace it whole.`);
  const target = exists || p, tabs = locate(root, target);
  let body = String(content ?? '');
  if (body && !body.endsWith('\n')) body += '\n';
  commit([{ path: target, abs: tabs, root, before: exists ? readRaw(tabs) : null, after: body }]);
  return { path: target, created: !exists, overwritten: !!exists };
}

export function appendToNote(root, { path, text, heading } = {}) {
  const n = open(root, path), { change, line } = appendChange(n.doc, text, heading);
  save(n, [change]);
  return { path: n.path, line, heading: heading || undefined };
}

const hasHeadingAtOrAbove = (body, level) => headings(body).some(h => h.level <= level);

export function replaceSection(root, { path, heading, new_body } = {}) {
  if (typeof new_body !== 'string') fail('new_body is required (use "" to empty the section).');
  const n = open(root, path), d = n.doc, h = findHeading(d, heading);
  const b = norm(new_body).replace(/^\n+/, '').replace(/\n+$/, '');
  if (hasHeadingAtOrAbove(b, h.level)) fail(`new_body has a heading of level ${h.level} or higher, which would end the section. Use a deeper heading, or change the other section with its own call.`);
  let first = h.i + 1;
  while (first < h.end && d.ls[first].trim() === '') first++;
  let change;
  if (first < h.end) {
    let last = h.end - 1;
    while (d.ls[last].trim() === '') last--;
    change = { from: d.starts[first], to: d.starts[last] + d.ls[last].length, insert: b };
  } else {
    if (!b) return { path: n.path, heading: d.ls[h.i], changed: false };
    const prefix = !d.hasBreak(h.i), at = d.next(h.i);
    change = { from: at, to: at, insert: (prefix ? '\n' : '') + '\n' + b + '\n' + (h.end - h.i - 1 === 0 && h.end < d.ls.length ? '\n' : '') };
  }
  const changed = save(n, [change]);
  return { path: n.path, heading: d.ls[h.i], line: h.i + 1, changed };
}

export function insertAfterLine(root, { path, anchor, text } = {}) {
  if (typeof anchor !== 'string' || !anchor.trim()) fail('anchor is required: text of one existing line.');
  if (/\n/.test(norm(anchor).trim())) fail('anchor must be inside one line. Use replace_text for text across lines.');
  const t = norm(text).replace(/\n+$/, '');
  if (!t) fail('text is empty.');
  const n = open(root, path), d = n.doc, a = norm(anchor).trim();
  const exact = d.ls.map((l, i) => [l, i]).filter(([l]) => l.trim() === a);
  const hits = exact.length === 1 ? exact : d.ls.map((l, i) => [l, i]).filter(([l]) => l.includes(a));
  if (!hits.length) fail(`Anchor "${a}" is not in ${n.path}. Check the exact text with read_note (case and spaces count).`);
  if (hits.length > 1) fail(`Anchor "${a}" is on ${hits.length} lines (${hits.slice(0, 5).map(([l, i]) => `line ${i + 1}: ${l.trim().slice(0, 60)}`).join('; ')}). Use a longer anchor that matches only one line.`);
  const i = hits[0][1], at = d.next(i);
  save(n, [{ from: at, to: at, insert: (d.hasBreak(i) ? '' : '\n') + t + '\n' }]);
  return { path: n.path, after_line: i + 1, line: i + 2 };
}

export function replaceText(root, { path, old_text, new_text } = {}) {
  if (typeof old_text !== 'string' || !old_text) fail('old_text is required: the exact text to replace.');
  if (typeof new_text !== 'string') fail('new_text is required (use "" to delete the text).');
  const n = open(root, path), t = n.doc.text, o = norm(old_text);
  const at = [];
  for (let i = t.indexOf(o); i >= 0; i = t.indexOf(o, i + o.length)) at.push(i);
  if (!at.length) fail(`old_text is not in ${n.path}. Check the exact text with read_note (case, spaces and line breaks count).`);
  if (at.length > 1) fail(`old_text appears ${at.length} times (lines ${at.slice(0, 6).map(i => t.slice(0, i).split('\n').length).join(', ')}). Add surrounding words so it matches once.`);
  const changed = save(n, [{ from: at[0], to: at[0] + o.length, insert: norm(new_text) }]);
  return { path: n.path, line: t.slice(0, at[0]).split('\n').length, changed };
}

// ---- rename with links ----

const SKIP = new Set(['node_modules', 'venv', '.venv', '__pycache__', 'site-packages']);
function allFiles(root, dir = '') {
  let es;
  try { es = readdirSync(join(root, dir), { withFileTypes: true }); } catch { return []; }
  return es.flatMap(e => {
    if (e.name.startsWith('.') || SKIP.has(e.name)) return [];
    const r = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? allFiles(root, r) : e.isFile() ? [r] : [];
  });
}
const readJson = (root, p) => { try { return JSON.parse(readFileSync(join(root, p), 'utf8')) || {}; } catch { return {}; } };

export function renameNote(root, { path, new_path } = {}) {
  const note = findNote(root, path), old = note.path;
  let want = typeof new_path === 'string' ? new_path.trim() : '';
  if (want && !want.includes('/') && old.includes('/')) want = old.slice(0, old.lastIndexOf('/') + 1) + want;
  const np = newPath(want, 'new_path');
  if (np === old) fail(`${old} already has that path.`);
  const clash = lowerIndex(root).get(np.toLowerCase());
  if (clash && clash.toLowerCase() !== old.toLowerCase()) fail(`${clash} already exists. Pick another new_path.`);
  const newAbs = locate(root, np);
  guardNew(root, newAbs);
  const all = allFiles(root), moved = new Map([[old, np]]);
  const before = new V.VaultIndex(all), after = new V.VaultIndex(all.map(p => p === old ? np : p));
  const format = readJson(root, '.obsidian/app.json').newLinkFormat || 'shortest';
  const base = old.slice(old.lastIndexOf('/') + 1).replace(/\.md$/i, '').toLowerCase(), enc = encodeURI(base).toLowerCase();
  const ops = [], files = [];
  let links = 0, oldOp = null;
  for (const p of all.filter(f => /\.md$/i.test(f))) {
    const abs = join(root, p), raw = readRaw(abs), doc = new Doc(raw), low = doc.text.toLowerCase();
    if (p !== old && !low.includes(base) && !low.includes(enc)) continue;
    const dst = p === old ? np : p;
    let [, , edits] = V.relink(doc.text, p, dst, before, after, moved, { format });
    const stop = doc.text.indexOf('\n%% kanban:settings');
    if (stop !== -1) edits = edits.filter(e => e.to <= stop + 1);
    const next = edits.length ? doc.apply(edits) : raw;
    if (p === old) { oldOp = { raw, next }; if (edits.length) { links += edits.length; files.push({ path: np, links: edits.length }); } continue; }
    if (!edits.length) continue;
    links += edits.length;
    files.push({ path: p, links: edits.length });
    ops.push({ path: p, abs, before: raw, after: next });
  }
  ops.push({ path: np, abs: newAbs, root, before: null, after: oldOp.next }, { path: old, abs: note.abs, before: oldOp.raw, after: null });
  commit(ops);
  return { from: old, to: np, links_updated: links, files_updated: files };
}

// ---- properties ----

function frontMatter(doc) {
  if (doc.ls[0] === undefined || doc.ls[0].trimEnd() !== '---') return null;
  for (let i = 1; i < doc.ls.length; i++) if (/^(---|\.\.\.)\s*$/.test(doc.ls[i])) return { end: i };
  fail('The note starts with --- but the front matter has no closing --- line. Fix that first (read_note shows it).');
}
const KEY = /^([A-Za-z0-9_][^:#]*?)\s*:(\s.*|)$/;

// Top-level keys of the front matter: { key, start, end (exclusive line), inline, rest (lines below) }.
function entries(doc, fm) {
  const out = [];
  for (let i = 1; i < fm.end; i++) {
    const m = KEY.exec(doc.ls[i]);
    if (!m) continue;
    let e = i + 1;
    while (e < fm.end && !KEY.exec(doc.ls[e]) && !doc.ls[e].startsWith('#')) e++;
    while (e > i + 1 && doc.ls[e - 1].trim() === '') e--;
    out.push({ key: m[1], start: i, end: e, inline: m[2].trim(), rest: doc.ls.slice(i + 1, e) });
    i = e - 1;
  }
  return out;
}
const dropComment = s => {
  const q = s[0];
  if (q === '"' || q === "'") { let i = 1; while (i < s.length && (s[i] !== q || (q === '"' && s[i - 1] === '\\'))) i++; return s.slice(0, i + 1) + s.slice(i + 1).replace(/\s+#.*$/, ''); }
  return s.replace(/\s+#.*$/, '');
};
function scalar(s) {
  s = s.trim();
  if (/^"/.test(s) && /"$/.test(s) && s.length > 1) { try { return JSON.parse(s); } catch { return s.slice(1, -1); } }
  if (/^'/.test(s) && /'$/.test(s) && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
  if (s === '' || s === '~' || /^null$/i.test(s)) return null;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}
function splitFlow(s) {
  const out = []; let cur = '', q = '';
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = ''; } else if (c === '"' || c === "'") { q = c; cur += c; } else if (c === ',') { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur.trim() || out.length) out.push(cur);
  return out;
}
function valueOf(e) {
  const inline = dropComment(e.inline);
  if (inline.startsWith('[') && inline.endsWith(']')) return splitFlow(inline.slice(1, -1)).map(scalar);
  if (!inline && e.rest.length && e.rest.every(l => /^\s*- /.test(l) || !l.trim())) return e.rest.filter(l => l.trim()).map(l => scalar(dropComment(l.replace(/^\s*- /, ''))));
  if (!inline && !e.rest.length) return null;
  if (!e.rest.length && !/^[|>]/.test(inline)) return scalar(inline);
  return [inline, ...e.rest].join('\n').trim();
}

export function getProperties(root, { path } = {}) {
  const n = open(root, path, true), fm = frontMatter(n.doc);
  if (!fm) return { path: n.path, has_front_matter: false, properties: {} };
  const properties = {};
  for (const e of entries(n.doc, fm)) if (!(e.key in properties)) properties[e.key] = valueOf(e);
  return { path: n.path, has_front_matter: true, properties };
}

const needsQuote = s => s === '' || /^\s|\s$/.test(s) || /[:#]\s|\s#|:$/.test(s) || /^[-?:,[\]{}#&*!|>'"%@`]/.test(s)
  || /^(true|false|null|~|yes|no|on|off)$/i.test(s) || /^-?\d+(\.\d+)?$/.test(s);
function out(v) {
  if (v === null) return '';
  if (typeof v === 'string') return needsQuote(v) ? JSON.stringify(v) : v;
  return String(v);
}
const okScalar = v => v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && !/[\n\r]/.test(v));

export function setProperty(root, { path, key, value } = {}) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9_][^:#\n]*$/.test(key) || key !== key.trim()) fail('key must be a plain property name such as "status" (no colon, no # and no line break).');
  const isList = Array.isArray(value);
  if (value === undefined || !(isList ? value.every(v => okScalar(v) && v !== null) : okScalar(value))) fail('value must be a string, number, boolean, null, or a list of strings and numbers (one line each).');
  const n = open(root, path, true), d = n.doc, fm = frontMatter(d);
  if (key === 'kanban-plugin' && K.isKanban(d.text)) fail('kanban-plugin makes this note a board; it is not changed here.');
  const asLines = isList ? (value.length ? [`${key}:`, ...value.map(v => `  - ${out(v)}`)] : [`${key}: []`]) : [`${key}: ${out(value)}`.trimEnd()];
  let change, created = false;
  const hit = fm && entries(d, fm).find(e => e.key === key);
  if (!fm) {
    created = true;
    change = { from: 0, to: 0, insert: `---\n${asLines.join('\n')}\n---\n` };
  } else if (!hit) {
    let k = fm.end - 1;
    while (k > 0 && d.ls[k].trim() === '') k--;
    change = { from: d.next(k), to: d.next(k), insert: asLines.join('\n') + '\n' };
  } else {
    const was = valueOf(hit);
    if (JSON.stringify(was) === JSON.stringify(value)) return { path: n.path, key, value, changed: false };
    const line = d.ls[hit.start];
    if (!isList && hit.end === hit.start + 1) {
      const colon = line.indexOf(':'), rest = line.slice(colon + 1), body = rest.replace(/\s+$/, '');
      const vs = rest.length - rest.trimStart().length, tail = rest.slice(dropComment(rest.trimStart()).length + vs);
      const keep = /^\s*#/.test(tail) ? tail.replace(/\s+$/, '') : '';
      void body;
      change = { from: d.starts[hit.start] + colon + 1, to: d.starts[hit.start] + line.length, insert: (out(value) === '' ? '' : ' ' + out(value)) + keep };
    } else {
      change = { from: d.starts[hit.start], to: d.starts[hit.end - 1] + d.ls[hit.end - 1].length, insert: asLines.join('\n') };
    }
  }
  const changed = save(n, [change]);
  return { path: n.path, key, value, changed, created_front_matter: created || undefined };
}

// ---- tasks ----

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const goodDate = s => DATE.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const TASK = /^\s*[-*+]\s+\[([ xX])\]\s?(.*)$/;
const HEAD = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;

function boardTasks(p, text) {
  const out = [];
  for (const lane of K.parse(text)) {
    if (lane.archive) continue;
    for (const c of lane.cards) {
      if (c.checked === null) continue;
      out.push({ path: p, line: text.slice(0, c.start).split('\n').length, text: c.text, done: c.checked, due: K.dateOf(c.text) || K.dayOf(lane.title), time: K.timeOf(c.text), list: lanePath(lane), board: true });
    }
  }
  return out;
}
function noteTasks(p, text) {
  const ls = text.split('\n'), hid = hiddenLines(ls), out = [], stack = [];
  let i = 0;
  if (ls[0] === '---') { const e = ls.indexOf('---', 1); if (e > 0) i = e + 1; }
  for (; i < ls.length; i++) {
    if (hid[i]) continue;
    const h = HEAD.exec(ls[i]);
    if (h) { while (stack.length && stack.at(-1).level >= h[1].length) stack.pop(); stack.push({ level: h[1].length, day: K.dayOf(h[2]) }); continue; }
    const m = TASK.exec(ls[i]);
    if (!m) continue;
    const day = [...stack].reverse().map(s => s.day).find(Boolean) || '';
    out.push({ path: p, line: i + 1, text: m[2], done: m[1] !== ' ', due: K.dateOf(m[2]) || day, time: K.timeOf(m[2]) });
  }
  return out;
}

export function listTasks(root, { path, tag, due_from, due_to, include_done = false, limit } = {}) {
  for (const [k, v] of [['due_from', due_from], ['due_to', due_to]]) if (v != null && !goodDate(v)) fail(`${k} must be a date like 2026-12-18.`);
  let files = notes(root);
  if (path) {
    const p = String(path).replace(/\/+$/, ''), abs = locate(root, p);
    if (isDir(abs)) { const pre = V.inVault(p) + '/'; files = files.filter(f => f.startsWith(pre)); } else files = [findNote(root, p).path];
  }
  const want = tag ? '#' + String(tag).replace(/^#/, '').toLowerCase() : '';
  const tagOk = t => !want || K.tagsOf(t).some(x => { x = x.toLowerCase(); return x === want || x.startsWith(want + '/'); });
  let tasks = [];
  for (const f of files) {
    let text;
    try { text = readRaw(join(root, f)).replace(/\r\n/g, '\n'); } catch { continue; }
    for (const t of K.isKanban(text) ? boardTasks(f, text) : noteTasks(f, text)) {
      if ((!t.done || include_done) && tagOk(t.text) && (!due_from || (t.due && t.due >= due_from)) && (!due_to || (t.due && t.due <= due_to))) tasks.push({ ...t, tags: K.tagsOf(t.text) });
    }
  }
  tasks = sortTasks(tasks, 'soon', t => t.due, t => t.text);
  const max = Math.min(Math.max(1, Math.floor(Number(limit)) || 200), 1000);
  return { count: tasks.length, more: tasks.length > max, tasks: tasks.slice(0, max).map(t => ({ ...t, due: t.due || undefined, time: t.time || undefined, board: t.board || undefined, list: t.list })) };
}

export function setCardDate(root, args = {}) {
  const date = args.date ?? null;
  if (date !== null && (typeof date !== 'string' || !goodDate(date))) fail('date must be YYYY-MM-DD, or null to clear the date.');
  if (args.time != null && !/^\d{1,2}:\d{2}$/.test(args.time)) fail('time must be like 14:30.');
  if (date === null && args.time) fail('time needs a date.');
  const b = load(root, args.board), lanes = K.parse(b.text), { card, lane } = findCard(lanes, args);
  const time = date === null ? '' : 'time' in args ? args.time || '' : K.timeOf(card.text);
  let changed = write(b, K.setWhen(b.text, card, date || '', time));
  // Like the tasks view: a card in a day list, or in a list that holds day lists, goes to the day list of its new date.
  const b2 = load(root, args.board), all = K.parse(b2.text), moved = all.flatMap(l => l.cards).find(c => c.start === card.start);
  const own = all.find(l => l.start === lane.start), isDay = !!K.dayOf(own.title);
  const under = l => !!l.parent && (l.parent.start === own.start || under(l.parent));
  const target = date ? all.find(l => K.dayOf(l.title) === date && (isDay || under(l))) : isDay && own.parent;
  let to;
  if (target && target.start !== own.start) { changed = write(b2, K.moveCard(b2.text, moved, target, null)) || changed; to = lanePath(target); }
  const fin = K.parse(load(root, args.board).text).flatMap(l => l.cards).find(c => c.text.replace(/\s*@@?\{[^}]*\}/g, '') === card.text.replace(/\s*@@?\{[^}]*\}/g, ''));
  return { board: b.path, card: fin ? fin.text : card.text, date, time: time || undefined, moved_to: to, changed };
}

export function addSubtask(root, args = {}) {
  if (typeof args.text !== 'string' || !args.text.trim()) fail('text is required.');
  const b = load(root, args.board), lanes = K.parse(b.text), { card, lane } = findCard(lanes, args);
  const ch = K.addSub(b.text, card, args.text);
  write(b, ch);
  return { board: b.path, list: lanePath(lane), card: card.text, index: card.subs.length, line: b.text.slice(0, ch[0].from).split('\n').length + (ch[0].insert.startsWith('\n') ? 1 : 0) };
}

// ---- daily note ----

export function appendToDailyNote(root, { text, date, heading } = {}) {
  let now = new Date();
  if (date != null) {
    if (typeof date !== 'string' || !goodDate(date)) fail('date must be YYYY-MM-DD (default: today).');
    const [y, m, dd] = date.split('-').map(Number);
    now = new Date(y, m - 1, dd, now.getHours(), now.getMinutes(), now.getSeconds());
  }
  const daily = readJson(root, '.obsidian/daily-notes.json'), app = readJson(root, '.obsidian/app.json');
  const day = V.dailyNote(daily, app, now);
  if (!day) fail('The daily note settings in .obsidian/daily-notes.json point outside the vault.');
  const folder = day.folders.find(f => isDir(join(root, f))) ?? day.folders[0];
  const p = (folder ? folder + '/' : '') + day.name + '.md', idx = lowerIndex(root);
  const found = idx.get(p.toLowerCase()), target = found || p, abs = locate(root, target);
  guardNew(root, abs);
  if (found) {
    const n = open(root, target), { change, line } = appendChange(n.doc, text, heading);
    save(n, [change]);
    return { path: target, created: false, line };
  }
  let body = '';
  if (day.template) {
    const t = idx.get(day.template.toLowerCase());
    if (!t) fail(`Daily note template "${day.template}" was not found. Fix the template in .obsidian/daily-notes.json or create that note.`);
    body = V.fillTemplate(readRaw(join(root, t)), { title: day.name }, {}, now);
  }
  const doc = new Doc(body), { change, line } = appendChange(doc, text, heading);
  commit([{ path: target, abs, root, before: null, after: doc.apply([change]) }]);
  return { path: target, created: true, line };
}

// ---- tool list ----

const W = { ...RW };
const PATH = str('Vault path like "Notes/Plan.md", or an Obsidian note name.');
const HEADING = str('Heading text without #, e.g. "Goal". Write "## Goal" to pin the level when the text repeats.');
const SAFE = ' Writes only that part of the file; nothing else changes. Never edits Kanban boards as text.';

export const EDIT_TOOLS = [
  {
    name: 'create_note', title: 'Create a note', annotations: W, run: createNote,
    description: 'Create a new Markdown note, with its folders. Refuses when the note already exists (nothing is written) unless overwrite=true. Only .md paths inside the vault; a missing .md is added. A final line break is added when missing.',
    inputSchema: { type: 'object', properties: { path: str('New note path, e.g. "Projects/Plan.md" or "Plan".'), content: str('The whole text of the note. May be empty.'), overwrite: { type: 'boolean', description: 'true to replace an existing note whole. Default false.' } }, required: ['path'] },
  },
  {
    name: 'append_to_note', title: 'Append to a note', annotations: W, run: appendToNote,
    description: 'Add text at the end of a note, or at the end of the section under heading (before the next heading of the same or higher level). A blank line is put between paragraphs; list items follow a list directly. Use this to add, never to change existing text.' + SAFE,
    inputSchema: { type: 'object', properties: { path: PATH, text: str('Markdown to add. A final line break is added.'), heading: HEADING }, required: ['path', 'text'] },
  },
  {
    name: 'replace_section', title: 'Replace a section', annotations: { ...W, idempotentHint: true }, run: replaceSection,
    description: 'Replace everything under one heading (its text, including sub-headings, up to the next heading of the same or higher level) with new_body. The heading line and all other parts of the note stay byte for byte. Use for rewriting one section; read_note with heading first.' + SAFE,
    inputSchema: { type: 'object', properties: { path: PATH, heading: HEADING, new_body: str('New text under the heading, without the heading line. "" empties the section.') }, required: ['path', 'heading', 'new_body'] },
  },
  {
    name: 'insert_after_line', title: 'Insert after a line', annotations: W, run: insertAfterLine,
    description: 'Insert new line(s) directly after the one line that contains anchor. anchor must match exactly one line, else the call fails and lists the lines; then use a longer anchor. For a change inside a line use replace_text.' + SAFE,
    inputSchema: { type: 'object', properties: { path: PATH, anchor: str('Text of one existing line (a part is enough, but it must be unique in the note).'), text: str('Line(s) to insert.') }, required: ['path', 'anchor', 'text'] },
  },
  {
    name: 'replace_text', title: 'Replace text in a note', annotations: { ...W, idempotentHint: false }, run: replaceText,
    description: 'Replace one exact piece of text (old_text, may span lines) with new_text. old_text must occur exactly once, else the call fails and says how many times and where. Use for small precise edits.' + SAFE,
    inputSchema: { type: 'object', properties: { path: PATH, old_text: str('Exact text now in the note.'), new_text: str('Text that replaces it; "" deletes it.') }, required: ['path', 'old_text', 'new_text'] },
  },
  {
    name: 'rename_note', title: 'Rename or move a note', annotations: W, run: renameNote,
    description: 'Rename a note, or move it to another folder, and update every [[wikilink]] and Markdown link to it in the vault (links keep their heading, alias and style; code blocks and inline code are left alone). Refuses when the new path exists. new_path without a folder keeps the folder.',
    inputSchema: { type: 'object', properties: { path: PATH, new_path: str('New name ("Better title") or new vault path ("Archive/2026/Old.md").') }, required: ['path', 'new_path'] },
  },
  {
    name: 'get_properties', title: 'Read properties', annotations: RO, run: getProperties,
    description: 'Read the YAML front matter (properties) of a note as JSON: strings, numbers, booleans, null and lists. has_front_matter is false when there is none.',
    inputSchema: { type: 'object', properties: { path: PATH }, required: ['path'] },
  },
  {
    name: 'set_property', title: 'Set a property', annotations: { ...W, idempotentHint: true }, run: setProperty,
    description: 'Set one front matter key of a note (string, number, boolean, null or a list). Only that key\'s line(s) change: other keys, comments and their order stay. Adds the key at the end, and a front matter block when the note has none. Does not delete keys.',
    inputSchema: { type: 'object', properties: { path: PATH, key: str('Property name, e.g. "status".'), value: { description: 'The value: string, number, boolean, null, or a list of strings or numbers.', type: ['string', 'number', 'boolean', 'null', 'array'], items: { type: ['string', 'number'] } } }, required: ['path', 'key', 'value'] },
  },
  {
    name: 'list_tasks', title: 'List open tasks', annotations: RO, run: listTasks,
    description: 'List open "- [ ]" tasks across the vault, in notes and on Kanban boards (archive lists are left out), soonest due first, undated last. due comes from @{YYYY-MM-DD} in the text, or from a day-list heading like "### 18/12/26" (a board list titled that way, or a note heading above the task). Filters: path (note or folder), tag, due_from and due_to (inclusive; undated tasks are then left out), include_done.',
    inputSchema: { type: 'object', properties: { path: str('Only this note or folder.'), tag: str('Only tasks with this tag, with or without #. A parent tag also matches its children.'), due_from: str('First due date, YYYY-MM-DD.'), due_to: str('Last due date, YYYY-MM-DD.'), include_done: { type: 'boolean', description: 'Also list ticked tasks. Default false.' }, limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Default 200.' } } },
  },
  {
    name: 'set_card_date', title: 'Set or clear a card date', annotations: { ...W, idempotentHint: true }, run: setCardDate,
    description: 'Set the @{date} of a Kanban card, or clear it with date=null. Like the tasks view: a card in a day list ("18/12/26") or in a list holding day lists moves to the day list of its new date when one exists. The existing time is kept unless time is given. Only the card line (and its move) changes.',
    inputSchema: { type: 'object', properties: { board: BOARD, ...CARD, list: str('Optional list the card is in (needed with card_index).'), date: { type: ['string', 'null'], description: 'YYYY-MM-DD, or null to clear date and time.' }, time: { type: ['string', 'null'], description: 'Optional HH:MM; null removes the time.' } }, required: ['board', 'date'] },
  },
  {
    name: 'add_subtask', title: 'Add a subtask', annotations: W, run: addSubtask,
    description: 'Add a "- [ ]" subtask under a Kanban card, indented like its other subtasks. Only one new line is written.',
    inputSchema: { type: 'object', properties: { board: BOARD, ...CARD, list: str('Optional list the card is in (needed with card_index).'), text: str('Subtask text, one line.') }, required: ['board', 'text'] },
  },
  {
    name: 'append_to_daily_note', title: 'Append to the daily note', annotations: W, run: appendToDailyNote,
    description: 'Add text to the daily note of today or of date. The folder, name format and template come from the vault\'s .obsidian/daily-notes.json; the note is created from its template when missing. optional heading appends under that section. Never rewrites existing text.',
    inputSchema: { type: 'object', properties: { text: str('Markdown to add, e.g. "- [ ] call Anna".'), date: str('Optional day, YYYY-MM-DD. Default today.'), heading: HEADING }, required: ['text'] },
  },
];

export const ALL_TOOLS = [...TOOLS, ...EDIT_TOOLS];
