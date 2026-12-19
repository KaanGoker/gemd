// @ts-check
// The board tools: list and read Kanban boards, add, move and tick cards.
// Every write goes through the kanban.mjs edits, so only the touched lines change and the settings block stays.
import * as K from '../core/kanban.mjs';
import { fail, findNote, notes, read } from './files.mjs';
import { join } from 'node:path';
import { commit } from './commit.mjs';
import { hiddenText } from './hiddenText.mjs';

/**
 * The board text with `\n` line ends (what kanban.mjs works on), and how to map its offsets back to the raw file.
 * @param {string} root
 * @param {unknown} ref
 * @returns {NoteRef & { raw: string, text: string, bom: number, crs: number[] }}
 */
export function load(root, ref) {
  const note = findNote(root, ref);
  const raw = read(note.abs);
  const bom = raw.startsWith('﻿') ? 1 : 0;
  const body = raw.slice(bom),
    text = body.replace(/\r\n/g, '\n');
  if (!K.isKanban(text))
    fail(`${note.path} is not a Kanban board (no kanban-plugin in its front matter). list_boards shows the boards.`);
  const crs = [];
  for (let i = 0, n = 0; i < body.length; i++) {
    if (body[i] === '\r' && body[i + 1] === '\n') crs.push(i - n++);
  }
  return { ...note, raw, text, bom, crs };
}

/**
 * @param {Lane} lane
 * @returns {string}
 */
export const lanePath = lane => {
  const p = [];
  for (let l = lane; l; l = l.parent) p.unshift(l.title);
  return p.join(' / ');
};

function cardInfo(card, index) {
  return {
    index,
    text: card.text,
    done: card.checked,
    date: K.dateOf(card.text) || undefined,
    time: K.timeOf(card.text) || undefined,
    tags: K.tagsOf(card.text),
    subtasks: card.subs.length ? card.subs.map(s => ({ text: s.text, done: s.checked })) : undefined,
  };
}

/**
 * @param {string} root
 * @returns {{ boards: { path: string; lists: number; cards: number; open: number; }[]; }}
 */
export function listBoards(root) {
  const boards = [];
  for (const n of notes(root)) {
    let text;
    try {
      text = read(join(root, n)).replace(/\r\n/g, '\n');
    } catch {
      continue;
    }
    if (!K.isKanban(text)) continue;
    const cards = K.parse(text)
      .filter(l => !l.archive)
      .flatMap(l => l.cards);
    boards.push({
      path: n,
      lists: K.parse(text).filter(l => !l.archive).length,
      cards: cards.length,
      open: cards.filter(c => !c.checked).length,
    });
  }
  return { boards };
}

/**
 * @param {string} root
 * @param {{ board?: unknown }} [options]
 * @returns {Record<string, unknown>}
 */
export function readBoard(root, { board } = {}) {
  const b = load(root, board),
    s = K.settings(b.text),
    done = s['complete-lists'] || [];
  const lists = K.parse(b.text).map((l, i) => ({
    index: i,
    title: l.title,
    path: lanePath(l),
    level: l.level,
    archive: l.archive || undefined,
    complete: done.includes(l.title) || undefined,
    cards: l.cards.map(cardInfo),
  }));
  return { path: b.path, lists, ...hiddenText(b.text) };
}

// A list by title, or by its path `Parent / Child` when the title repeats.
function findList(lanes, ref, what = 'list') {
  if (typeof ref !== 'string' || !ref.trim()) fail(`${what} is required.`);
  const want = ref.trim().toLowerCase(),
    norm = s => s.toLowerCase().replace(/\s*\/\s*/g, '/');
  let hits = lanes.filter(l => l.title.toLowerCase() === want);
  if (hits.length !== 1) {
    const byPath = lanes.filter(l => norm(lanePath(l)) === norm(want));
    if (byPath.length) hits = byPath;
  }
  if (hits.length === 1) return hits[0];
  const names = (hits.length ? hits : lanes).map(lanePath).join('; ');
  fail(
    hits.length
      ? `More than one list is called "${ref}": ${names}. Pass the full path.`
      : `No list "${ref}". Lists: ${names}.`,
  );
}

/**
 * A card by `card_index` in `list`, or by its text: exact, then any case, then a part of it; it must be unique.
 * @param {Lane[]} lanes
 * @param {CardArgs} args
 * @returns {{ card: Card, lane: Lane }}
 */
export function findCard(lanes, args) {
  const lane = args.list != null && args.list !== '' ? findList(lanes, args.list) : null;
  if (args.card_index != null) {
    if (!lane) fail('card_index needs list.');
    const card = typeof args.card_index === 'number' ? lane.cards[args.card_index] : undefined;
    if (!Number.isInteger(args.card_index) || !card)
      fail(`No card ${args.card_index} in ${lanePath(lane)}; it has ${lane.cards.length} cards, from index 0.`);
    return { card, lane };
  }
  if (typeof args.card !== 'string' || !args.card.trim()) fail('Pass card (its text) or card_index with list.');
  const pool = (lane ? [lane] : lanes.filter(l => !l.archive)).flatMap(l =>
    l.cards.map((card, index) => ({ card, lane: l, index })),
  );
  const want = args.card.trim(),
    low = want.toLowerCase();
  for (const test of [
    c => c.text.trim() === want,
    c => c.text.trim().toLowerCase() === low,
    c => c.text.toLowerCase().includes(low),
  ]) {
    const hits = pool.filter(h => test(h.card));
    if (hits.length === 1) return hits[0];
    if (hits.length > 1)
      fail(
        `"${want}" matches ${hits.length} cards: ${hits.map(h => `${lanePath(h.lane)} [${h.index}] ${h.card.text}`).join('; ')}. Pass more of the text, or list with card_index.`,
      );
  }
  const above = pool.find(h => h.card.subs.some(s => s.text.toLowerCase().includes(low)));
  if (above)
    fail(`"${want}" is a subtask of the card "${above.card.text}". Pass that card, and the subtask in subtask.`);
  fail(`No card matching "${want}"${lane ? ` in ${lanePath(lane)}` : ''}. read_board lists the cards.`);
}

/**
 * Apply kanban.mjs changes (offsets in the `\n` text) to the raw file: offsets shift past BOM and `\r`, new line ends
 * follow the file.
 * @param {ReturnType<typeof load>} b
 * @param {Change[]} changes
 * @returns {boolean}
 */
export function write(b, changes) {
  const stop = b.text.indexOf('\n%% kanban:settings');
  if (stop !== -1 && changes.some(c => c.from > stop + 1 || c.to > stop + 1))
    fail('Refused: the edit would touch the kanban settings block.');
  const before = n => {
    let lo = 0,
      hi = b.crs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (b.crs[m] < n) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  const at = n => n + b.bom + before(n);
  const eol = b.crs.length * 2 > (b.text.match(/\n/g) || []).length ? '\r\n' : '\n';
  const raw = K.apply(
    b.raw,
    changes.map(c => ({ from: at(c.from), to: at(c.to), insert: c.insert.replace(/\n/g, eol) })),
  );
  commit([{ path: b.path, abs: b.abs, before: b.raw, after: raw }]);
  return raw !== b.raw;
}

const where = (text, start) => text.slice(0, start).split('\n').length;

const pos = (p, n) => {
  if (p == null) return null;
  if (!Number.isInteger(p) || p < 0) fail('position is a card index from 0.');
  return Math.min(p, n);
};

/**
 * @param {string} root
 * @param {CardArgs} [options]
 * @returns {{ board: string; list: string; index: number; card: string; line: number; }}
 */
export function addCard(root, { board, list, text, position } = {}) {
  const b = load(root, board),
    lanes = K.parse(b.text),
    lane = findList(lanes, list);
  if (typeof text !== 'string' || !text.trim()) fail('text is required.');
  const p = pos(position, lane.cards.length),
    top = K.settings(b.text)['new-card-insertion-method'] === 'prepend';
  const changes =
    p == null || p >= lane.cards.length
      ? K.addCard(b.text, lane, text, top && p == null)
      : K.insertCard(lane.cards[p].start, text);
  write(b, changes);
  // addCard starts the card on a new line when the file has no final line break.
  const start = changes[0].from + (changes[0].insert.startsWith('\n') ? 1 : 0);
  const l = K.parse(K.apply(b.text, changes))[lanes.indexOf(lane)],
    index = l.cards.findIndex(c => c.start === start);
  return { board: b.path, list: lanePath(lane), index, card: l.cards[index].text, line: where(b.text, start) };
}

/**
 * @param {string} root
 * @param {CardArgs} [args]
 * @returns {Record<string, unknown>}
 */
export function moveCard(root, args = {}) {
  const b = load(root, args.board),
    lanes = K.parse(b.text),
    { card, lane: from } = findCard(lanes, args),
    to = findList(lanes, args.to_list, 'to_list');
  const others = to.cards.filter(c => c !== card),
    p = pos(args.position, others.length);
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

/**
 * Tick or untick one `- [ ]` line under a card; the card itself stays as it is.
 * @param {ReturnType<typeof load>} b
 * @param {Lane} lane
 * @param {Card} card
 * @param {CardArgs} args
 */
function setSubtaskDone(b, lane, card, args) {
  const { subtask } = args,
    done = args.done === true;
  if (typeof subtask !== 'string' || !subtask.trim()) fail('subtask must be the text of the subtask.');
  const low = subtask.trim().toLowerCase(),
    subs = card.subs.filter(s => s.checked !== null),
    exact = subs.filter(s => s.text.trim().toLowerCase() === low),
    hits = exact.length ? exact : subs.filter(s => s.text.toLowerCase().includes(low)),
    names = subs.map(s => s.text).join('; ') || 'none';
  if (!hits.length) fail(`No subtask matching "${subtask}" under "${card.text}". Its subtasks: ${names}.`);
  if (hits.length > 1) fail(`"${subtask}" matches ${hits.length} subtasks of "${card.text}": ${names}. Pass more of the text.`);
  const [sub] = hits;
  const changed = write(b, sub.checked === done ? [] : K.toggle(b.text, sub.marker));
  const line = where(b.text, sub.marker);
  return { board: b.path, list: lanePath(lane), card: card.text, subtask: sub.text, done, changed, line };
}

/**
 * @param {string} root
 * @param {CardArgs} [args]
 * @returns {{ board: string; list: string; card: string; done: boolean; changed: boolean; line: number; }}
 */
export function setCardDone(root, args = {}) {
  if (typeof args.done !== 'boolean') fail('done must be true or false.');
  const b = load(root, args.board),
    lanes = K.parse(b.text),
    { card, lane } = findCard(lanes, args);
  if (args.subtask != null) return setSubtaskDone(b, lane, card, args);
  let changes = [];
  if (card.marker === -1) changes = [{ from: card.start + 2, to: card.start + 2, insert: args.done ? '[x] ' : '[ ] ' }];
  else if (card.checked !== args.done) changes = K.toggle(b.text, card.marker);
  const changed = write(b, changes);
  return {
    board: b.path,
    list: lanePath(lane),
    card: card.text,
    done: args.done,
    changed,
    line: where(b.text, card.start),
  };
}
