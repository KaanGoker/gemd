// @ts-check
// Drag and drop bookkeeping: clearing the drop marks, list ownership and the drop of a card or list.
import * as K from '../../core/kanban.mjs';
import { root, text } from '../shared.js';
import { moveBlock } from './menus.js';
import { edit } from './edit.js';
import { isComplete } from './lanes.js';

/**
 * `li` is the dragged list's index: is `at` that list or one of its sublists?
 * @param {Lane[]} lanes
 * @param {number} li
 * @param {number} at
 * @returns {boolean}
 */
export const ownTree = (lanes, li, at) => at >= li && at < li + K.subtreeSize(lanes, li);

export const clearTaskDrop = () => {
  for (const o of root.querySelectorAll('.over, .drop-before, .drop-after'))
    o.classList.remove('over', 'drop-before', 'drop-after');
};

// Moving a card (onto a lane or before a card) or a lane with its sublanes (before or after the target lane).
export const clearDrop = () => {
  for (const o of root.querySelectorAll('.lane.over, .lane.drop-before, .lane.drop-after'))
    o.classList.remove('over', 'drop-before', 'drop-after');
};

/**
 * A lane dropped before or after a lane takes its level; dropped into it, it becomes its last sublist.
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @returns {Drag}
 */
export function dropper(lanes, s) {
  /** @type {Drag} */
  const drag = { v: null, zone: 'into' };
  drag.drop = (lane, li, before) => {
    const d = drag.v;
    drag.v = null;
    if (!d) return;
    if (d.lane) {
      if (lane.archive || (li >= d.li && li < d.li + K.subtreeSize(lanes, d.li))) return;
      const end = li + K.subtreeSize(lanes, li);
      if (drag.zone === 'into') moveBlock(lanes, d.li, end, lane.level + 1);
      else moveBlock(lanes, d.li, drag.zone === 'before' ? li : end, lane.level);
    } else if (lane.archive) {
      edit(K.archiveCards(text, [d.card]));
    } else {
      edit(K.moveCard(text, d.card, lane, before, isComplete(s, lane)));
    }
  };
  return drag;
}
