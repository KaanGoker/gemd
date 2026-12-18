// The vault tools of the Gemd MCP server: plain Node, no VS Code API.
// Paths are vault-relative with `/`. Every board write goes through the kanban.mjs edits,
// so only the touched lines change and the `%% kanban:settings` block is never rewritten.
import { readdirSync, readFileSync, statSync, lstatSync, realpathSync } from 'node:fs';
import { join, resolve, relative, isAbsolute, sep, posix, dirname } from 'node:path';
import * as K from './kanban.mjs';
import { splitLink, section } from './links.mjs';
import { headings } from './headings.mjs';
import { commit, CommitError } from './mcp-commit.mjs';

export class ToolError extends Error {}
export { CommitError };
export const fail = msg => { throw new ToolError(msg); };

const SKIP = new Set(['node_modules', 'venv', '.venv', '__pycache__', 'site-packages']);

// Every `.md` file under the root, vault-relative, sorted; dot folders (.obsidian, .git, .trash) and symlinks are skipped.
export function notes(root, dir = '') {
  let entries;
  try { entries = readdirSync(join(root, dir), { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...notes(root, rel));
    else if (e.isFile() && /\.md$/i.test(e.name)) out.push(rel);
  }
  return out;
}

const within = (root, abs) => { const r = relative(root, abs); return r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r); };

// The real path of `abs`, or when it does not exist yet, of its nearest existing parent folder.
// Fails closed: a dangling symlink, a loop or an unreadable folder is an error, never a skipped check.
function realOrParent(abs) {
  for (let d = abs; ; d = dirname(d)) {
    let st = null;
    try { st = lstatSync(d); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (st) return realpathSync(d);
    if (dirname(d) === d) return d;
  }
}

// The absolute path of `p` inside the vault; anything outside (`..`, an absolute path elsewhere, a symlink out,
// also one that points nowhere yet) is refused.
export function locate(root, p) {
  const abs = resolve(root, p);
  if (!within(root, abs)) fail(`${p} is outside the vault`);
  let real;
  try { real = realOrParent(abs); } catch { fail(`${p} is outside the vault, or leads through a broken symlink or an unreadable folder`); }
  if (!within(realpathSync(root), real)) fail(`${p} is outside the vault`);
  return abs;
}

const isFile = abs => { try { return statSync(abs).isFile(); } catch { return false; } };
const rel = (root, abs) => relative(root, abs).split(sep).join('/');

// A note by vault path (`Boards/Project Board.md`), path without `.md`, or Obsidian name (`Research`, `[[Research#Goal|x]]`).
// Returns {path, abs, sub} with the `#heading` part, if any, in sub.
export function findNote(root, ref) {
  if (typeof ref !== 'string' || !ref.trim()) fail('A note path is required.');
  const [file, sub] = splitLink(ref.trim().replace(/^!?\[\[|\]\]$/g, '').split('|')[0]);
  if (!file) fail('A note path is required.');
  const want = /\.md$/i.test(file) ? file : file + '.md';
  const abs = locate(root, want);
  if (isFile(abs)) return { path: rel(root, abs), abs, sub };
  // Obsidian style: the name anywhere in the vault, shortest path wins.
  const low = want.toLowerCase().replace(/^\.?\//, '');
  const hit = notes(root).filter(n => n.toLowerCase() === low || n.toLowerCase().endsWith('/' + low)).sort((a, b) => a.length - b.length)[0];
  if (!hit) fail(`No note named ${file}. Use search_notes to find it.`);
  return { path: hit, abs: join(root, hit), sub };
}

export const read = abs => readFileSync(abs, 'utf8');
export const clip = (s, n = 200) => s.length > n ? s.slice(0, n - 3) + '...' : s;

export function searchNotes(root, { query, limit = 20, folder } = {}) {
  const terms = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) fail('query is empty.');
  const max = Math.min(Math.max(1, Math.floor(Number(limit)) || 20), 100);
  const pre = folder ? rel(root, locate(root, folder)).replace(/\/?$/, '/') : '';
  const all = notes(root).filter(n => !pre || pre === '/' || n.startsWith(pre));
  const has = s => { const l = s.toLowerCase(); return terms.every(t => l.includes(t)); };
  const results = [];
  let more = false;
  const add = r => { if (results.length < max) results.push(r); else more = true; };
  for (const n of all) if (has(posix.basename(n, '.md'))) add({ path: n, line: null, snippet: posix.basename(n, '.md'), match: 'title' });
  for (const n of all) {
    if (more) break;
    let lines;
    try { lines = read(join(root, n)).split(/\r?\n/); } catch { continue; }
    lines.forEach((l, i) => { if (has(l)) add({ path: n, line: i + 1, snippet: clip(l.trim()), match: 'text' }); });
  }
  return { query: String(query), results, more };
}

export function readNote(root, { path, heading } = {}) {
  const note = findNote(root, path);
  const text = read(note.abs);
  const sub = (heading ?? note.sub ?? '').trim().replace(/^#+\s*/, '');
  if (!sub) return { path: note.path, content: text };
  const part = section(text, sub);
  if (part === null) {
    const list = headings(text.replace(/\r\n/g, '\n')).map(h => h.text);
    fail(`No heading "${sub}" in ${note.path}. Headings: ${list.join(', ') || 'none'}.`);
  }
  return { path: note.path, heading: sub, content: part };
}

const WIKI = /!?\[\[([^\]|#^\n]+)(?:[#^][^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g;
const MD = /\]\(([^)\s]+?\.md)(?:#[^)\s]*)?\)/gi;
const decode = s => { try { return decodeURI(s); } catch { return s; } };

// Notes that link to `path`, with the line of each link (wikilinks, embeds and Markdown links).
// shortcut: a bare `[[Name]]` counts even when another note of the same name is closer to the linking note.
export function backlinks(root, { path } = {}) {
  const target = findNote(root, path).path, noExt = target.replace(/\.md$/i, '').toLowerCase();
  const links = name => { const l = name.trim().replace(/\.md$/i, '').replace(/^\.?\//, '').toLowerCase(); return !!l && (l === noExt || noExt.endsWith('/' + l)); };
  const out = [];
  for (const n of notes(root)) {
    if (n === target) continue;
    let lines;
    try { lines = read(join(root, n)).split(/\r?\n/); } catch { continue; }
    lines.forEach((line, i) => {
      const wiki = [...line.matchAll(WIKI)].some(m => links(m[1]));
      const md = !wiki && [...line.matchAll(MD)].some(m => {
        const href = decode(m[1]);
        return !/^[a-z][\w+.-]*:/i.test(href) && posix.normalize(posix.join(posix.dirname(n), href)).toLowerCase() === target.toLowerCase();
      });
      if (wiki || md) out.push({ path: n, line: i + 1, text: clip(line.trim()) });
    });
  }
  return { path: target, backlinks: out };
}

// The board text with `\n` line ends (what kanban.mjs works on), and how to map its offsets back to the raw file.
export function load(root, ref) {
  const note = findNote(root, ref);
  const raw = read(note.abs);
  const bom = raw.startsWith('﻿') ? 1 : 0;
  const body = raw.slice(bom), text = body.replace(/\r\n/g, '\n');
  if (!K.isKanban(text)) fail(`${note.path} is not a Kanban board (no kanban-plugin in its front matter). list_boards shows the boards.`);
  const crs = [];
  for (let i = 0, n = 0; i < body.length; i++) { if (body[i] === '\r' && body[i + 1] === '\n') crs.push(i - n++); }
  return { ...note, raw, text, bom, crs };
}

export const lanePath = lane => { const p = []; for (let l = lane; l; l = l.parent) p.unshift(l.title); return p.join(' / '); };

function cardInfo(card, index) {
  return {
    index, text: card.text, done: card.checked, date: K.dateOf(card.text) || undefined, time: K.timeOf(card.text) || undefined,
    tags: K.tagsOf(card.text), subtasks: card.subs.length ? card.subs.map(s => ({ text: s.text, done: s.checked })) : undefined,
  };
}

export function listBoards(root) {
  const boards = [];
  for (const n of notes(root)) {
    let text;
    try { text = read(join(root, n)).replace(/\r\n/g, '\n'); } catch { continue; }
    if (!K.isKanban(text)) continue;
    const cards = K.parse(text).filter(l => !l.archive).flatMap(l => l.cards);
    boards.push({ path: n, lists: K.parse(text).filter(l => !l.archive).length, cards: cards.length, open: cards.filter(c => !c.checked).length });
  }
  return { boards };
}

export function readBoard(root, { board } = {}) {
  const b = load(root, board), s = K.settings(b.text), done = s['complete-lists'] || [];
  const lists = K.parse(b.text).map((l, i) => ({
    index: i, title: l.title, path: lanePath(l), level: l.level, archive: l.archive || undefined,
    complete: done.includes(l.title) || undefined, cards: l.cards.map(cardInfo),
  }));
  return { path: b.path, lists };
}

// A list by title, or by its path `Parent / Child` when the title repeats.
function findList(lanes, ref, what = 'list') {
  if (typeof ref !== 'string' || !ref.trim()) fail(`${what} is required.`);
  const want = ref.trim().toLowerCase(), norm = s => s.toLowerCase().replace(/\s*\/\s*/g, '/');
  let hits = lanes.filter(l => l.title.toLowerCase() === want);
  if (hits.length !== 1) { const byPath = lanes.filter(l => norm(lanePath(l)) === norm(want)); if (byPath.length) hits = byPath; }
  if (hits.length === 1) return hits[0];
  const names = (hits.length ? hits : lanes).map(lanePath).join('; ');
  fail(hits.length ? `More than one list is called "${ref}": ${names}. Pass the full path.` : `No list "${ref}". Lists: ${names}.`);
}

// A card by `card_index` in `list`, or by its text: exact, then any case, then a part of it; it must be unique.
export function findCard(lanes, args) {
  const lane = args.list != null && args.list !== '' ? findList(lanes, args.list) : null;
  if (args.card_index != null) {
    if (!lane) fail('card_index needs list.');
    const card = lane.cards[args.card_index];
    if (!Number.isInteger(args.card_index) || !card) fail(`No card ${args.card_index} in ${lanePath(lane)}; it has ${lane.cards.length} cards, from index 0.`);
    return { card, lane };
  }
  if (typeof args.card !== 'string' || !args.card.trim()) fail('Pass card (its text) or card_index with list.');
  const pool = (lane ? [lane] : lanes.filter(l => !l.archive)).flatMap(l => l.cards.map((card, index) => ({ card, lane: l, index })));
  const want = args.card.trim(), low = want.toLowerCase();
  for (const test of [c => c.text.trim() === want, c => c.text.trim().toLowerCase() === low, c => c.text.toLowerCase().includes(low)]) {
    const hits = pool.filter(h => test(h.card));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) fail(`"${want}" matches ${hits.length} cards: ${hits.map(h => `${lanePath(h.lane)} [${h.index}] ${h.card.text}`).join('; ')}. Pass more of the text, or list with card_index.`);
  }
  fail(`No card matching "${want}"${lane ? ` in ${lanePath(lane)}` : ''}. read_board lists the cards.`);
}

// Apply kanban.mjs changes (offsets in the `\n` text) to the raw file: offsets shift past BOM and `\r`, new line ends follow the file.
export function write(b, changes) {
  const stop = b.text.indexOf('\n%% kanban:settings');
  if (stop !== -1 && changes.some(c => c.from > stop + 1 || c.to > stop + 1)) fail('Refused: the edit would touch the kanban settings block.');
  const before = n => { let lo = 0, hi = b.crs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b.crs[m] < n) lo = m + 1; else hi = m; } return lo; };
  const at = n => n + b.bom + before(n);
  const eol = b.crs.length * 2 > (b.text.match(/\n/g) || []).length ? '\r\n' : '\n';
  const raw = K.apply(b.raw, changes.map(c => ({ from: at(c.from), to: at(c.to), insert: c.insert.replace(/\n/g, eol) })));
  commit([{ path: b.path, abs: b.abs, before: b.raw, after: raw }]);
  return raw !== b.raw;
}

const where = (text, start) => text.slice(0, start).split('\n').length;
const pos = (p, n) => { if (p == null) return null; if (!Number.isInteger(p) || p < 0) fail('position is a card index from 0.'); return Math.min(p, n); };

export function addCard(root, { board, list, text, position } = {}) {
  const b = load(root, board), lanes = K.parse(b.text), lane = findList(lanes, list);
  if (typeof text !== 'string' || !text.trim()) fail('text is required.');
  const p = pos(position, lane.cards.length), top = K.settings(b.text)['new-card-insertion-method'] === 'prepend';
  const changes = p == null || p >= lane.cards.length ? K.addCard(b.text, lane, text, top && p == null) : K.insertCard(lane.cards[p].start, text);
  write(b, changes);
  // addCard starts the card on a new line when the file has no final line break.
  const start = changes[0].from + (changes[0].insert.startsWith('\n') ? 1 : 0);
  const l = K.parse(K.apply(b.text, changes))[lanes.indexOf(lane)], index = l.cards.findIndex(c => c.start === start);
  return { board: b.path, list: lanePath(lane), index, card: l.cards[index].text, line: where(b.text, start) };
}

export function moveCard(root, args = {}) {
  const b = load(root, args.board), lanes = K.parse(b.text), { card, lane: from } = findCard(lanes, args), to = findList(lanes, args.to_list, 'to_list');
  const others = to.cards.filter(c => c !== card), p = pos(args.position, others.length);
  const before = p == null || p >= others.length ? null : others[p];
  const complete = (K.settings(b.text)['complete-lists'] || []).includes(to.title);
  const changes = K.moveCard(b.text, card, to, before, complete);
  // A no-op from moveCard (already there) can still need the tick a complete list gives.
  const tick = !changes.length && complete && card.checked === false ? K.toggle(b.text, card.marker) : [];
  const changed = write(b, changes.length ? changes : tick);
  const index = changes.length ? (before ? p : others.length) : to.cards.indexOf(card);
  const done = K.parse(K.apply(b.text, changes.length ? changes : tick))[lanes.indexOf(to)].cards[index].checked;
  return { board: b.path, card: card.text, from: lanePath(from), to: lanePath(to), index, changed, done };
}

export function setCardDone(root, args = {}) {
  if (typeof args.done !== 'boolean') fail('done must be true or false.');
  const b = load(root, args.board), lanes = K.parse(b.text), { card, lane } = findCard(lanes, args);
  let changes = [];
  if (card.marker === -1) changes = [{ from: card.start + 2, to: card.start + 2, insert: args.done ? '[x] ' : '[ ] ' }];
  else if (card.checked !== args.done) changes = K.toggle(b.text, card.marker);
  const changed = write(b, changes);
  return { board: b.path, list: lanePath(lane), card: card.text, done: args.done, changed, line: where(b.text, card.start) };
}

export const str = description => ({ type: 'string', description });
export const BOARD = str('The board note: vault path like "Boards/Project Board.md", or its name.');
export const CARD = {
  card: str('The card by its text: exact, any case, or a unique part of it.'),
  card_index: { type: 'integer', minimum: 0, description: 'Or the card by its index (from 0) in list, as read_board shows it.' },
};
export const RO = { readOnlyHint: true, openWorldHint: false };
export const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

// The tool list: name, schema, annotations and handler, in the order tools/list returns them.
export const TOOLS = [
  {
    name: 'search_notes', title: 'Search notes', annotations: RO, run: searchNotes,
    description: 'Find notes in the vault by words in their file name or text. Every word must appear (any case). Returns path, line (1-based, null for a file-name match) and the matching line.',
    inputSchema: { type: 'object', properties: { query: str('Words to find.'), limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Most results to return, default 20.' }, folder: str('Only search under this vault folder.') }, required: ['query'] },
  },
  {
    name: 'read_note', title: 'Read a note', annotations: RO, run: readNote,
    description: 'Read a note as Markdown. path is a vault path ("Notes/Plan.md") or an Obsidian name ("Plan"). heading returns only that section, up to the next heading of the same or higher level; "^id" returns one block.',
    inputSchema: { type: 'object', properties: { path: str('Vault path or note name.'), heading: str('Optional heading text (without #) or ^block-id.') }, required: ['path'] },
  },
  {
    name: 'backlinks', title: 'Backlinks', annotations: RO, run: backlinks,
    description: 'List the notes that link to a note ([[wikilinks]], ![[embeds]] and Markdown links), with the line number and text of each link.',
    inputSchema: { type: 'object', properties: { path: str('Vault path or note name of the linked note.') }, required: ['path'] },
  },
  {
    name: 'list_boards', title: 'List Kanban boards', annotations: RO, run: listBoards,
    description: 'List the Obsidian Kanban boards in the vault (notes with kanban-plugin in their front matter), with their counts of lists, cards and open cards.',
    inputSchema: { type: 'object', additionalProperties: false },
  },
  {
    name: 'read_board', title: 'Read a Kanban board', annotations: RO, run: readBoard,
    description: 'Read a Kanban board: its lists in order (index, title, path for nested lists, archive) and their cards (index from 0, text, done, date, time, tags, subtasks). Use the list titles and card indexes in add_card, move_card and set_card_done.',
    inputSchema: { type: 'object', properties: { board: BOARD }, required: ['board'] },
  },
  {
    name: 'add_card', title: 'Add a card', annotations: RW, run: addCard,
    description: 'Add a card to a list of a Kanban board. Only one new line is written. Put a date in the text as @{YYYY-MM-DD}, tags as #tag, links as [[Note]].',
    inputSchema: { type: 'object', properties: { board: BOARD, list: str('List title, or "Parent / Child" when the title repeats.'), text: str('Card text, one line.'), position: { type: 'integer', minimum: 0, description: 'Optional index in the list, from 0. Default: the end (the top when the board adds cards at the top).' } }, required: ['board', 'list', 'text'] },
  },
  {
    name: 'move_card', title: 'Move a card', annotations: RW, run: moveCard,
    description: 'Move a card (with its subtasks) to another list or position on the same board. Only the card lines move. A list marked complete ticks the card.',
    inputSchema: { type: 'object', properties: { board: BOARD, ...CARD, list: str('Optional list the card is in now (needed with card_index).'), to_list: str('Target list title, or "Parent / Child".'), position: { type: 'integer', minimum: 0, description: 'Optional index in the target list, from 0. Default: the end.' } }, required: ['board', 'to_list'] },
  },
  {
    name: 'set_card_done', title: 'Tick or untick a card', annotations: { ...RW, idempotentHint: true }, run: setCardDone,
    description: 'Mark a card done ([x]) or not done ([ ]). Only the checkbox character changes.',
    inputSchema: { type: 'object', properties: { board: BOARD, ...CARD, list: str('Optional list the card is in (needed with card_index).'), done: { type: 'boolean', description: 'true to tick, false to untick.' } }, required: ['board', 'done'] },
  },
];
