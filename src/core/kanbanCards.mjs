// @ts-check
// Card edits: move, insert, add, tick, edit, delete, duplicate, dates, links, archive. Each returns text changes.
import { META, parse, subtreeSize } from './kanbanModel.mjs';
import { lanesEnd } from './kanbanLanes.mjs';

/**
 * An insert at the end of a file without a final line break starts on a new line.
 * @param {string} text
 * @param {number} at
 * @returns {string}
 */
export const nl = (text, at) => (at > 0 && text[at - 1] !== '\n' ? '\n' : '');

/**
 * @param {string} text
 * @param {Card} card
 * @returns {string}
 */
export function block(text, card) {
  const b = text.slice(card.start, card.end);
  return b.endsWith('\n') ? b : b + '\n';
}

/**
 * Move a card before `beforeCard`, or to the end of `lane` when beforeCard is null.
 * `complete`: the target lane is in the board's `complete-lists`, so the card gets ticked on the way in.
 * Blank lines right above `beforeCard` belong to the card above them (or, past the first one, to the lane heading),
 * so the card goes in before them: a card moved away and back keeps a blank line below it on its side.
 * @param {string} text
 * @param {Card} card
 * @param {Lane} lane
 * @param {Card | null} beforeCard
 * @param {boolean} [complete=false]
 * @returns {Change[]}
 */
export function moveCard(text, card, lane, beforeCard, complete = false) {
  let at = beforeCard ? beforeCard.start : lane.insertAt;
  const i = beforeCard ? lane.cards.findIndex(c => c.start === beforeCard.start) : -1;
  if (i >= 0) {
    const above = i > 0 ? lane.cards[i - 1].end : lane.headEnd + (text[lane.headEnd] === '\n' ? 1 : 0);
    if (above < at && /^\n+$/.test(text.slice(above, at))) at = above;
  }
  if (at >= card.start && at <= card.end) return [];
  let b = block(text, card);
  if (complete) b = b.replace(/^- \[ \]/, '- [x]');
  const del = { from: card.start, to: card.end, insert: '' };
  const ins = { from: at, to: at, insert: nl(text, at) + b };
  return at < card.start ? [ins, del] : [del, ins];
}

// Every kind of line break counts: a lone `\r` is one for other editors.
const oneLine = s => s.split(/[\n\r\u2028\u2029]/).map(l => l.trim()).filter(Boolean).join(' ');

/**
 * A new card at `at`, an offset at a line start.
 * @param {number} at
 * @param {string} title
 * @returns {Change[]}
 */
export function insertCard(at, title) {
  return [{ from: at, to: at, insert: `- [ ] ${oneLine(title)}\n` }];
}

/**
 * A `- [ ]` subtask after the card's last line, indented like its other subtasks (a tab when it has none).
 * @param {string} text
 * @param {Card} card
 * @param {string} title
 * @returns {Change[]}
 */
export function addSub(text, card, title) {
  const b = text.slice(card.start, card.end),
    indent = (/\n([ \t]+)- /.exec(b) || [])[1] || '\t';
  const line = `${indent}- [ ] ${oneLine(title)}\n`;
  return [{ from: card.end, to: card.end, insert: b.endsWith('\n') ? line : '\n' + line }];
}

/**
 * `top`: the board's `new-card-insertion-method` is prepend.
 * @param {string} text
 * @param {Lane} lane
 * @param {string} title
 * @param {boolean} [top=false]
 * @returns {Change[]}
 */
export function addCard(text, lane, title, top = false) {
  const at = top && lane.cards.length ? lane.cards[0].start : lane.insertAt,
    [c] = insertCard(at, title);
  return [{ ...c, insert: nl(text, at) + c.insert }];
}

/**
 * @param {string} text
 * @param {number} marker
 * @returns {Change[]}
 */
export function toggle(text, marker) {
  return [{ from: marker, to: marker + 1, insert: text[marker] === ' ' ? 'x' : ' ' }];
}

const cardPrefix = (text, card) => text.slice(card.start, card.lineEnd).match(/^- (?:\[[ xX]\] ?)?/)[0];

/**
 * The editable part of a card: its block without the `- [ ] ` prefix and the final line break.
 * @param {string} text
 * @param {Card} card
 * @returns {string}
 */
export function cardSource(text, card) {
  return text.slice(card.start, card.end).replace(/\n$/, '').slice(cardPrefix(text, card).length);
}

/**
 * @param {string} text
 * @param {Card} card
 * @param {string} source
 * @returns {Change[]}
 */
export function editCard(text, card, source) {
  return [{ from: card.start, to: card.end, insert: cardPrefix(text, card) + source.replace(/\s+$/, '') + '\n' }];
}

/**
 * @param {string} text
 * @param {Card} card
 * @returns {Change[]}
 */
export function deleteCard(text, card) {
  return [{ from: card.start, to: card.end, insert: '' }];
}

/**
 * @param {string} text
 * @param {Card} card
 * @returns {Change[]}
 */
export function duplicateCard(text, card) {
  return [{ from: card.end, to: card.end, insert: nl(text, card.end) + block(text, card) }];
}

/**
 * Set the card's `@{date}`, or add one at the end of its first line.
 * @param {string} text
 * @param {Card} card
 * @param {string} date
 * @returns {Change[]}
 */
export function setDate(text, card, date) {
  const line = text.slice(card.start, card.lineEnd),
    tag = `@{${date}}`;
  return [
    {
      from: card.start,
      to: card.lineEnd,
      insert: /@\{[^{}]*\}/.test(line) ? line.replace(/@\{[^{}]*\}/, tag) : line + ' ' + tag,
    },
  ];
}

/**
 * Tasks view: the card's `@{date}` and `@@{time}` at the end of its first line; an empty date clears both.
 * Each goes with the one blank Gemd writes before it, so a date set and cleared gives the line back byte for byte.
 * @param {string} text
 * @param {Card} card
 * @param {string} date
 * @param {string} [time='']
 * @returns {Change[]}
 */
export function setWhen(text, card, date, time = '') {
  const line = text.slice(card.start, card.lineEnd).replace(/[ \t]?@@?\{[^{}]*\}/g, '');
  return [
    { from: card.start, to: card.lineEnd, insert: line + (date ? ` @{${date}}` + (time ? ` @@{${time}}` : '') : '') },
  ];
}

/**
 * "New note from card": the card text becomes `[[name]]`, its trailing dates and tags stay.
 * Returns null when nothing is left to name the note.
 * @param {string} text
 * @param {Card} card
 * @returns {{ name: string; changes: Change[]; } | null}
 */
export function linkCard(text, card) {
  const name = card.text
    .replace(new RegExp(`(^|\\s)(${META})`, 'gu'), '$1')
    .replace(/\[\[|\]\]/g, '')
    .replace(/[\\/:*?"<>|^#[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return null;
  const s = card.start + text.slice(card.start).indexOf(card.text);
  // The run of dates and tags that reaches the end of the text, found in one pass.
  let from = 0,
    end = -1;
  for (const m of card.text.matchAll(new RegExp(`(?<!\\s)\\s+(?:${META})`, 'gu'))) {
    if (m.index !== end) from = m.index;
    end = m.index + m[0].length;
  }
  const rest = end === card.text.length ? card.text.slice(from) : '';
  return { name, changes: [{ from: s, to: s + card.text.length, insert: `[[${name}]]${rest}` }] };
}

/**
 * Checked cards of lane i and its sublanes, in board order.
 * @param {Lane[]} lanes
 * @param {number} i
 * @returns {Card[]}
 */
export const checkedInTree = (lanes, i) =>
  lanes.slice(i, i + subtreeSize(lanes, i)).flatMap(l => l.cards.filter(c => c.checked));

/**
 * @param {string} body
 * @returns {string}
 */
export const archiveSection = body => `\n***\n\n## Archive\n\n${body}\n`;

/**
 * Cards go to the end of the `## Archive` lane after `***`; both are created when missing.
 * @param {string} text
 * @param {Card[]} cards
 * @returns {Change[]}
 */
export function archiveCards(text, cards) {
  if (!cards.length) return [];
  const arch = parse(text).find(l => l.archive);
  const body = cards.map(c => block(text, c)).join('');
  const dels = cards.map(c => ({ from: c.start, to: c.end, insert: '' }));
  const at = arch ? arch.insertAt : lanesEnd(text);
  return [...dels, { from: at, to: at, insert: arch ? nl(text, at) + body : archiveSection(body) }];
}

/**
 * The `^id` block reference Obsidian links to, added to the card's first line when missing.
 * @param {string} text
 * @param {Card} card
 * @returns {{ id: string; changes: Change[]; }}
 */
export function blockId(text, card) {
  const m = /\s\^([\w-]+)$/.exec(card.text);
  if (m) return { id: m[1], changes: [] };
  const id = Math.random().toString(36).slice(2, 8);
  return { id, changes: [{ from: card.lineEnd, to: card.lineEnd, insert: ' ^' + id }] };
}
