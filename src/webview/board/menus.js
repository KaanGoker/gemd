// @ts-check
// The card menu and the list menu (right-click or the dots button), and moving a list with its sublists.
import * as K from '../../core/kanban.mjs';
import { boardLanes, isComplete, lanePath } from './lanes.js';
import { edit, redraw } from './edit.js';
import { note, text, vscode } from '../shared.js';
import { adder, editCard, noteFromCard, pickDate } from './editors.js';
import { menu } from './menu.js';
import { ui } from './state.js';

/**
 * @param {MouseEvent} e
 * @param {Lane} lane
 * @param {Card} card
 * @param {KanbanSettings} s
 * @param {MenuItem[]} [extra] items put before the card's own
 */
export function cardMenu(e, lane, card, s, extra = []) {
  e.preventDefault();
  const moveTo = boardLanes()
    .filter(l => l.start !== lane.start)
    .map(l =>
      /** @type {MenuItem} */ (['board', lanePath(l), () => edit(K.moveCard(text, card, l, null, isComplete(s, l)))]),
    );
  /** @type {MenuItem} */
  const del = ['trash', '!Delete card', () => edit(K.deleteCard(text, card))];
  /** @type {MenuItem[]} */
  const items = lane.archive
    ? [['board', 'Move to list', moveTo], '-', del]
    : [
        ...extra,
        [
          'edit',
          'Edit card',
          () => {
            const target = /** @type {Element} */ (e.target);
            editCard(target.closest('.card') || /** @type {HTMLTableRowElement} */ (target.closest('tr')).cells[1], card);
          },
        ],
        ['note', 'New note from card', () => noteFromCard(card)],
        [
          'link',
          'Copy link to card',
          () => {
            const { id, changes } = K.blockId(text, card);
            if (changes.length) edit(changes);
            vscode.postMessage({ type: 'copy', text: `[[${note.title}#^${id}]]` });
          },
        ],
        '-',
        ['copy', 'Duplicate card', () => edit(K.duplicateCard(text, card))],
        ['before', 'Insert card before', () => adder(lane, card.start)],
        ['after', 'Insert card after', () => adder(lane, card.end)],
        ['up', 'Move to top', () => edit(K.moveCard(text, card, lane, lane.cards[0]))],
        ['down', 'Move to bottom', () => edit(K.moveCard(text, card, lane, null))],
        ['archive', 'Archive card', () => edit(K.archiveCards(text, [card]))],
        del,
        '-',
        ['date', 'Add date', () => pickDate(card)],
        '-',
        ['board', 'Move to list', moveTo],
      ];
  menu(e.clientX, e.clientY, items);
}

/**
 * Move lane `li` and its sublanes before lane `to` (an index, lanes.length for the end) at heading `level`,
 * keeping the `list-collapse` flags with their lanes.
 * @param {Lane[]} lanes
 * @param {number} li
 * @param {number} to
 * @param {number} level
 */
export function moveBlock(lanes, li, to, level) {
  const n = K.subtreeSize(lanes, li),
    fold = K.settings(text)['list-collapse'];
  const changes = K.moveLane(text, lanes[li], lanes[to] || null, level);
  if (!changes.length) return;
  edit([
    ...changes,
    ...(fold
      ? K.setSetting(
          text,
          'list-collapse',
          K.moveFlags(fold, li, n, to, lanes.length).map(f => !!f),
        )
      : []),
  ]);
}

/**
 * `li` is the lane's index among the board lanes, which Obsidian's `list-collapse` flags follow.
 * `sortItems` replaces the file sort (the tasks view sorts the view, not the file).
 * @param {MouseEvent} e
 * @param {Lane} lane
 * @param {number} li
 * @param {MenuItem[]} [extra]
 * @param {MenuItem[] | null} [sortItems=null]
 */
export function laneMenu(e, lane, li, extra = [], sortItems = null) {
  const sort = (by, dir) => () => edit(K.sortLane(text, lane, by, dir));
  const lanes = boardLanes(),
    n = K.subtreeSize(lanes, li),
    pi = lanes.findIndex(l => l.start === lane.parent?.start);
  const add = (at, level) => () => {
    ui.rename = at;
    edit([...K.addLane(text, 'New list', lanes[at] || null, level), ...K.foldSplice(text, at, 0, 1)]);
  };
  // A list can go into any list outside its own subtree; it becomes the last sublist there.
  const into = lanes
    .map((l, i) => /** @type {[Lane, number]} */ ([l, i]))
    .filter(([l, i]) => (i < li || i >= li + n) && l.level < 6)
    .map(([l, i]) =>
      /** @type {MenuItem} */ (['board', lanePath(l), () => moveBlock(lanes, li, i + K.subtreeSize(lanes, i), l.level + 1)]),
    );
  menu(e.clientX, e.clientY, [
    [
      'edit',
      'Edit list',
      () => {
        ui.rename = li;
        redraw();
      },
    ],
    ['archive', 'Archive cards', () => edit(K.archiveCards(text, K.checkedInTree(lanes, li)))],
    '-',
    ['listBefore', 'Insert list before', add(li, lane.level)],
    ['listAfter', 'Insert list after', add(li + n, lane.level)],
    ...(lane.level < 6 ? [/** @type {MenuItem} */ (['plus', 'Add sublist', add(li + n, lane.level + 1)])] : []),
    '-',
    ['board', 'Move into list', into],
    ...(pi >= 0
      ? [
          /** @type {MenuItem} */ ([
            'listBefore',
            'Move out of ' + lane.parent.title,
            () => moveBlock(lanes, li, pi + K.subtreeSize(lanes, pi), lane.parent.level),
          ]),
        ]
      : []),
    '-',
    ['archive', 'Archive list', () => edit([...K.archiveLane(text, lane), ...K.foldSplice(text, li, n)])],
    [
      'trash',
      n > 1 ? '!Delete list and its sublists' : '!Delete list',
      () => edit([...K.deleteLane(text, lane), ...K.foldSplice(text, li, n)]),
    ],
    '-',
    [
      'sort',
      'Sort by',
      sortItems || /** @type {MenuItem[]} */ ([
        ['date', 'Date, oldest first', sort('date', 'asc')],
        ['date', 'Date, newest first', sort('date', 'desc')],
        ['text', 'Card text A to Z', sort('text', 'asc')],
        ['text', 'Card text Z to A', sort('text', 'desc')],
      ]),
    ],
    ...extra,
  ]);
}
