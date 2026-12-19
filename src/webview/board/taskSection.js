// @ts-check
// A named sublist inside a tasks box: fold arrow, count, add and menu buttons, drag and drop.
import * as K from '../../core/kanban.mjs';
import { saveTasksState, tasks, ui } from './state.js';
import { el, iconBtn } from './dom.js';
import { edit, redraw } from './edit.js';
import { laneMenu, moveBlock } from './menus.js';
import { editLane, inputIn } from './editors.js';
import { startOffer } from './taskItem.js';
import { text } from '../shared.js';
import { clearTaskDrop, ownTree } from './dragdrop.js';
import { isComplete } from './lanes.js';

/**
 * A named sublist inside a box: drag its name to move it with its own sublists; a list dropped on it goes before or
 * after it (upper or lower half) at its level, a task dropped on it goes to the end of that sublist.
 * @param {Lane} lane
 * @param {string} label
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @param {Drag} drag
 * @param {number} n open tasks, shown when the section is folded
 * @param {MenuItem[] | null} [sortItems=null]
 * @returns {HTMLElement}
 */
export function sectionEl(lane, label, lanes, s, drag, n, sortItems = null) {
  const closed = tasks.shut.has(lane.title);
  const sec = el('div', 'gsec' + (closed ? ' shut' : ''));
  const fold = iconBtn('chevron', closed ? 'Expand' : 'Collapse', 'fold');
  fold.onclick = e => {
    e.stopPropagation();
    if (closed) tasks.shut.delete(lane.title);
    else tasks.shut.add(lane.title);
    saveTasksState();
    redraw();
  };
  sec.append(fold, el('span', null, label));
  if (closed && n) sec.append(el('small', null, String(n)));
  const li = lanes.indexOf(lane);
  // The same list menu as a box (rename, add, move, archive, delete): dots button or right-click.
  const more = iconBtn('dots', 'List menu', 'more');
  more.onclick = e => {
    e.stopPropagation();
    laneMenu(e, lane, li, [], sortItems);
  };
  sec.oncontextmenu = e => {
    e.preventDefault();
    laneMenu(e, lane, li, [], sortItems);
  };
  // Add a task straight into this section, next to its name; the box's own Add a task stays at the top.
  const plus = iconBtn('plus', `Add a task to ${label}`, 'more secadd');
  plus.onclick = e => {
    e.stopPropagation();
    if (closed) {
      tasks.shut.delete(lane.title);
      saveTasksState();
    }
    const spot = el('div');
    sec.after(spot);
    inputIn(
      spot,
      '',
      `Title (goes to ${label}), Enter to add, Esc to cancel`,
      v => {
        startOffer(v);
        edit(K.addCard(text, lane, v, true));
      },
      1,
    );
  };
  sec.append(plus, more);
  sec.draggable = true;
  sec.ondragstart = e => {
    e.stopPropagation();
    drag.v = { lane, li };
    e.dataTransfer.effectAllowed = 'move';
    sec.classList.add('dragging');
  };
  sec.ondragend = () => {
    sec.classList.remove('dragging');
    drag.v = null;
    clearTaskDrop();
  };
  const half = e => {
    const r = sec.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  };
  sec.ondragover = e => {
    const d = drag.v;
    if (!d || (d.lane && ownTree(lanes, d.li, li))) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    sec.classList.add(d.card ? 'over' : 'drop-' + half(e));
  };
  sec.ondragleave = () => sec.classList.remove('over', 'drop-before', 'drop-after');
  sec.ondrop = e => {
    const d = drag.v;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    drag.v = null;
    if (d.card) edit(K.moveCard(text, d.card, lane, null, isComplete(s, lane)));
    else if (!ownTree(lanes, d.li, li))
      moveBlock(lanes, d.li, half(e) === 'before' ? li : li + K.subtreeSize(lanes, li), lane.level);
  };
  // Double-click renames; a sublist just made with Add sublist opens for its name.
  sec.ondblclick = () => editLane(sec, lane);
  if (ui.rename === li) {
    ui.rename = null;
    setTimeout(() => editLane(sec, lane));
  }
  return sec;
}
