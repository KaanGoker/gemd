// @ts-check
// Swim lanes: the board split into horizontal rows by tag. A card sits in the row of its first tag;
// cards without a tag sit in "No tag". Pure; the view lives in board.js, the row never goes into the file
// except through `retag`, which edits the one card line.
import { TAG, tagsOf } from './kanban.mjs';

export const NO_TAG = 'No tag';

// The first tag of the card's first line (with its `#`), or ''.
/**
 * @param {Card} card
 * @returns {string}
 */
export const firstTag = card => tagsOf(card.text)[0] || '';

const keyOf = tag => tag.toLowerCase();

// Rows for the board lanes (archive left out): [{key, label, cells}], tags A to Z, "No tag" last and always there.
// `cells[i]` holds the cards of lane i that belong to the row.
/**
 * @param {Lane[]} lanes
 * @returns {any[]}
 */
export function swimGrid(lanes) {
  const rows = new Map();
  const row = card => {
    const tag = firstTag(card),
      k = keyOf(tag);
    if (!rows.has(k)) rows.set(k, { key: k, label: tag || NO_TAG, tag, cells: lanes.map(() => []) });
    return rows.get(k);
  };
  row({ text: '' });
  lanes.forEach((lane, i) => {
    for (const card of lane.cards) row(card).cells[i].push(card);
  });
  return [...rows.values()].sort((a, b) => (!a.key ? 1 : !b.key ? -1 : a.key.localeCompare(b.key)));
}

// Change the card's first tag to `tag` (`#x` or `x`); '' removes it. With no tag on the line, `#x` goes at the end of
// the line, before a `^block` id. Only the tag bytes (and one blank next to them) change.
/**
 * @param {string} text
 * @param {Card} card
 * @param {string} tag
 * @returns {Change[]}
 */
export function retag(text, card, tag) {
  const t = tag ? '#' + tag.replace(/^#/, '') : '';
  const line = text.slice(card.start, card.lineEnd);
  const pre = /^- (?:\[[ xX]\] ?)?/.exec(line)?.[0].length ?? 0;
  const re = new RegExp(TAG.source, 'gu'),
    m = re.exec(line.slice(pre));
  if (!m) {
    if (!t) return [];
    const id = /\s\^[\w-]+$/.exec(line),
      at = card.start + (id ? id.index : line.length);
    return [{ from: at, to: at, insert: ' ' + t }];
  }
  if (m[2] === t) return [];
  const from = card.start + pre + m.index + m[1].length,
    to = from + m[2].length;
  if (t) return [{ from, to, insert: t }];
  // Removed with the blank before it; a tag at the very start takes the blank after it.
  if (m[1]) return [{ from: from - 1, to, insert: '' }];
  return [{ from, to: text[to] === ' ' ? to + 1 : to, insert: '' }];
}

// What dropping `card` (now in `from`) on lane `to`, row `row` (its tag, '' for No tag), before card `before` or at the
// lane end, has to do: {tag, move}. `tag` is the new first tag when the row changes (undefined when it stays); the card
// moves when the list changes or it is dropped before another card.
/**
 * @param {Card} card
 * @param {any} from
 * @param {any} to
 * @param {any} row
 * @param {any} before
 * @returns {{ tag: any; move: boolean; }}
 */
export function swimDrop(card, from, to, row, before) {
  const rowChanged = keyOf(firstTag(card)) !== keyOf(row);
  return { tag: rowChanged ? row : undefined, move: from.start !== to.start || !!before };
}
