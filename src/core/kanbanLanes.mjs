// @ts-check
// List edits: add, rename, delete, move with sublists, sort, archive, and the fold flags that follow the lists.
import { dateOf, parse, setSetting, settings, settingsAt } from './kanbanModel.mjs';
import { archiveSection, block, nl } from './kanbanCards.mjs';

const heading = (level, title) => '#'.repeat(level) + ' ' + title.trim();

// Every heading in a lane block moves by `d` levels, kept within # to ######.
const shiftHeadings = (b, d) =>
  d ? b.replace(/^(#{1,6}) /gm, (_, h) => '#'.repeat(Math.min(6, Math.max(1, h.length + d))) + ' ') : b;

// Archive a whole lane with its sublanes: their cards go to the archive, the lanes go away.
/**
 * @param {string} text
 * @param {Lane} lane
 * @returns {Change[]}
 */
export function archiveLane(text, lane) {
  const lanes = parse(text),
    arch = lanes.find(l => l.archive);
  const body = lanes
    .filter(l => !l.archive && l.start >= lane.start && l.start < lane.treeEnd)
    .flatMap(l => l.cards)
    .map(c => block(text, c))
    .join('');
  const del = { from: lane.start, to: lane.treeEnd, insert: '' };
  if (arch)
    return body ? [del, { from: arch.insertAt, to: arch.insertAt, insert: nl(text, arch.insertAt) + body }] : [del];
  const at = lanesEnd(text);
  // The last lane: replace it with the new archive section in one edit.
  return at === lane.treeEnd
    ? [{ from: lane.start, to: lane.treeEnd, insert: archiveSection(body).slice(1) }]
    : [del, { from: at, to: at, insert: archiveSection(body) }];
}

// Where a new lane goes when appended: after the last board lane, before `***` and the settings.
/**
 * @param {string} text
 * @returns {number}
 */
export function lanesEnd(text) {
  const lanes = parse(text).filter(l => !l.archive);
  return lanes.length ? lanes.at(-1).end : settingsAt(text);
}

/**
 * @param {string} text
 * @param {string} title
 * @param {any} [before=null]
 * @param {number} [level=2]
 * @returns {Change[]}
 */
export function addLane(text, title, before = null, level = 2) {
  const at = before ? before.start : lanesEnd(text);
  const lead = at > 0 && text[at - 1] !== '\n' ? '\n' : '';
  return [{ from: at, to: at, insert: `${lead}${heading(level, title)}\n\n\n\n` }];
}

/**
 * @param {string} text
 * @param {Lane} lane
 * @param {string} title
 * @returns {{ from: any; to: number; insert: string; }[]}
 */
export function renameLane(text, lane, title) {
  const end = lane.headEnd - (text[lane.headEnd - 1] === '\n' ? 1 : 0);
  return [{ from: lane.start, to: end, insert: heading(lane.level, title) }];
}

// A lane goes with its sublanes.
/**
 * @param {string} text
 * @param {Lane} lane
 * @returns {Change[]}
 */
export function deleteLane(text, lane) {
  return [{ from: lane.start, to: lane.treeEnd, insert: '' }];
}

// Move a lane and its sublanes before `before` (or to the end), at heading `level`; the sublanes keep their depth under
// it.
/**
 * @param {string} text
 * @param {Lane} lane
 * @param {any} before
 * @param {number} [level=lane.level]
 * @returns {Change[]}
 */
export function moveLane(text, lane, before, level = lane.level) {
  const at = before ? before.start : lanesEnd(text);
  let b = shiftHeadings(text.slice(lane.start, lane.treeEnd), level - lane.level);
  if (at === lane.start || at === lane.treeEnd)
    return level === lane.level ? [] : [{ from: lane.start, to: lane.treeEnd, insert: b }];
  if (at > lane.start && at < lane.treeEnd) return [];
  if (!b.endsWith('\n')) b += '\n';
  const del = { from: lane.start, to: lane.treeEnd, insert: '' };
  const ins = { from: at, to: at, insert: nl(text, at) + b };
  return at < lane.start ? [ins, del] : [del, ins];
}

// The `list-collapse` flags after the block of `n` lanes at `li` moves before lane `to`.
/**
 * @param {boolean[]} fold
 * @param {number} li
 * @param {number} n
 * @param {any} to
 * @param {number} [len]
 * @returns {any[]}
 */
export function moveFlags(fold, li, n, to, len = Math.max(fold.length, to)) {
  const order = Array.from({ length: len }, (_, i) => i),
    moved = order.splice(li, n);
  order.splice(to > li ? to - n : to, 0, ...moved);
  return order.map(i => fold[i]);
}

// Sort the cards of a lane by 'text' or 'date', `dir` 'asc' or 'desc' (cards without a date last either way, A to Z
// among themselves); blank lines between cards are dropped.
/**
 * @param {string} text
 * @param {Lane} lane
 * @param {string} by
 * @param {string} [dir='asc']
 * @returns {Change[]}
 */
export function sortLane(text, lane, by, dir = 'asc') {
  if (lane.cards.length < 2) return [];
  const sign = dir === 'desc' ? -1 : 1,
    low = c => c.text.toLowerCase();
  const cmp =
    by === 'date'
      ? (a, b) => {
          const x = dateOf(a.text),
            y = dateOf(b.text);
          return !x !== !y ? (x ? -1 : 1) : x !== y ? x.localeCompare(y) * sign : low(a).localeCompare(low(b));
        }
      : (a, b) => low(a).localeCompare(low(b)) * sign;
  const sorted = [...lane.cards].sort(cmp);
  const from = lane.cards[0].start,
    to = lane.cards.at(-1).end;
  // Loose text between cards would be dropped by the rewrite, so such a lane is not sorted.
  let rest = text.slice(from, to);
  for (const c of lane.cards) rest = rest.replace(text.slice(c.start, c.end), '');
  if (rest.trim()) return [];
  return [{ from, to, insert: sorted.map(c => block(text, c)).join('') }];
}

// Keep Obsidian's per-lane `list-collapse` flags in step when lanes are inserted or removed at `index`.
/**
 * @param {string} text
 * @param {number} index
 * @param {number} remove
 * @param {number} [insert=0]
 * @returns {Change[]}
 */
export function foldSplice(text, index, remove, insert = 0) {
  const fold = settings(text)['list-collapse'];
  if (!fold) return [];
  const next = [...fold];
  next.splice(index, remove, ...Array(insert).fill(false));
  return setSetting(text, 'list-collapse', next);
}
