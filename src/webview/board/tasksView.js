// @ts-check
// The tasks view: the boxes on the left, the lists panel on the right.
import * as K from '../../core/kanban.mjs';
import { el, icon, iconBtn } from './dom.js';
import { saveTasksState, tasks, ui } from './state.js';
import { edit, redraw } from './edit.js';
import { taskList } from './taskList.js';
import { clearTaskDrop, ownTree } from './dragdrop.js';
import { follow, text } from '../shared.js';
import { isComplete } from './lanes.js';
import { moveBlock } from './menus.js';
import { inputIn } from './editors.js';

/**
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @returns {HTMLElement}
 */
export function tasksView(lanes, s) {
  const wrap = el('div', 'tasks-view');
  // The lists panel sits on the right and folds to a thin strip with one button.
  const side = el('nav', 'tasks-side' + (tasks.sideOpen ? '' : ' shut'));
  const toggle = iconBtn('right', tasks.sideOpen ? 'Hide lists' : 'Show lists', 'side-toggle');
  toggle.onclick = () => {
    tasks.sideOpen = !tasks.sideOpen;
    saveTasksState();
    redraw();
  };
  side.append(toggle);
  const all = el('div', 'all');
  all.innerHTML = icon('tasks') + '<span>All tasks</span>';
  const head = el('button', 'lists-head' + (tasks.listsOpen ? ' open' : ''));
  head.innerHTML = '<span>Lists</span>' + icon('chevron');
  head.onclick = () => {
    tasks.listsOpen = !tasks.listsOpen;
    redraw();
  };
  side.append(all, head);
  const main = el('div', 'tasks-main');
  const top = Math.min(...lanes.map(l => l.level));
  const inFolded = l => !!l.parent && (tasks.folded.has(l.parent.title) || inFolded(l.parent));
  // One drag for the whole view: a task ({card}) or a list with its sublists ({lane, li}), from a box or the sidebar.
  /** @type {Drag} */
  const drag = { v: null, zone: 'into' };
  lanes.forEach((lane, li) => {
    if (tasks.listsOpen && !inFolded(lane)) side.append(listRow(lane, li));
    if (!lane.parent && !tasks.hidden.has(lane.title)) main.append(taskList(lane, li, lanes, s, drag));
  });
  ui.rename = null; // a new day sublist has no header to rename in
  // A sidebar row: fold arrow (lists with sublists), tick, name, open count; drag it to move the list and its sublists.
  // A list dropped on a row goes before or after it; a task dropped on a row goes to the end of that list.
  function listRow(lane, li) {
    const row = el('label', 'list-row');
    row.style.paddingLeft = 4 + (lane.level - top) * 16 + 'px';
    const kids = K.subtreeSize(lanes, li) > 1;
    const fold = iconBtn(
      'chevron',
      tasks.folded.has(lane.title) ? 'Expand' : 'Collapse',
      'fold' + (tasks.folded.has(lane.title) ? ' shut' : ''),
    );
    fold.style.visibility = kids ? '' : 'hidden';
    fold.onclick = e => {
      e.preventDefault();
      if (tasks.folded.has(lane.title)) tasks.folded.delete(lane.title);
      else tasks.folded.add(lane.title);
      saveTasksState();
      redraw();
    };
    const box = el('input');
    box.type = 'checkbox';
    box.checked = !tasks.hidden.has(lane.title);
    box.onchange = () => {
      if (box.checked) tasks.hidden.delete(lane.title);
      else tasks.hidden.add(lane.title);
      saveTasksState();
      redraw();
    };
    row.append(
      fold,
      box,
      el('span', 'name', lane.title),
      el('small', null, String(lane.cards.filter(c => !c.checked).length)),
    );
    row.draggable = true;
    const half = e => {
      const r = row.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
    };
    const own = () => !!drag.v?.lane && ownTree(lanes, drag.v.li, li);
    row.ondragstart = e => {
      drag.v = { lane, li };
      e.dataTransfer.effectAllowed = 'move';
    };
    row.ondragend = () => {
      drag.v = null;
      clearTaskDrop();
    };
    row.ondragover = e => {
      if (!drag.v || own()) return;
      e.preventDefault();
      clearTaskDrop();
      row.classList.add(drag.v.card ? 'over' : 'drop-' + half(e));
    };
    row.ondragleave = () => row.classList.remove('over', 'drop-before', 'drop-after');
    row.ondrop = e => {
      e.preventDefault();
      clearTaskDrop();
      const d = drag.v;
      drag.v = null;
      if (d?.card) edit(K.moveCard(text, d.card, lane, null, isComplete(s, lane)));
      else if (d?.lane && !ownTree(lanes, d.li, li))
        moveBlock(lanes, d.li, half(e) === 'before' ? li : li + K.subtreeSize(lanes, li), lane.level);
    };
    return row;
  }
  if (tasks.listsOpen) {
    const add = el('button', 'add-lane');
    add.innerHTML = icon('add') + '<span>Create new list</span>';
    add.onclick = () =>
      inputIn(add, '', 'List name, Enter to add', v => edit(K.addLane(text, v.replace(/\s*\n\s*/g, ' '))), 1);
    side.append(add);
  }
  if (!tasks.sideOpen) side.replaceChildren(toggle);
  wrap.append(main, side);
  wrap.onclick = e => {
    const a = /** @type {Element} */ (e.target).closest('a[data-target],a[data-href]');
    if (a) follow(a);
  };
  return wrap;
}
