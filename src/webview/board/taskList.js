// @ts-check
// One box of the tasks view: a top list with its sublists, Add a task, and the folded Completed tasks.
import * as K from '../../core/kanban.mjs';
import { saveTasksState, tasks, ui } from './state.js';
import { el, icon, iconBtn } from './dom.js';
import { editLane, inputIn } from './editors.js';
import { edit, redraw } from './edit.js';
import { SORTS } from '../../core/tasksort.mjs';
import { laneMenu, moveBlock } from './menus.js';
import { clearTaskDrop, ownTree } from './dragdrop.js';
import { text } from '../shared.js';
import { isComplete } from './lanes.js';
import { startOffer, taskEl } from './taskItem.js';
import { dateGroups } from './taskGroups.js';
import { sectionEl } from './taskSection.js';

// One box per top list: its own cards, then each shown sublist (a named section, shown even when empty; a day list's
// cards carry its day as a chip, an empty day list is left out), all completed cards folded at the bottom like Google
// Tasks.
/**
 * @param {any} top
 * @param {any} li
 * @param {Lane[]} lanes
 * @param {any} s
 * @param {any} drag
 * @returns {any}
 */
export function taskList(top, li, lanes, s, drag) {
  const under = l => !!l.parent && (l.parent === top || under(l.parent));
  const parts = [
    [top, ''],
    ...lanes.filter(l => under(l) && !tasks.hidden.has(l.title)).map(l => [l, K.dayOf(l.title) ? '' : l.title]),
  ];
  const box = el('section', 'lane tlist');
  box.dataset.start = top.start;
  const head = el('header');
  const title = el('h3', null, top.title);
  title.ondblclick = () => editLane(title, top);
  const more = iconBtn('dots', 'List menu', 'more');
  // Group by date is a view switch per box, kept by the host like hidden and folded lists, never in the file.
  const grouped = tasks.groups.has(top.title),
    mode = tasks.sorts.get(top.title) || '';
  const extra = [
    '-',
    [
      grouped ? 'check' : 'date',
      'Group by date',
      () => {
        if (grouped) tasks.groups.delete(top.title);
        else tasks.groups.add(top.title);
        saveTasksState();
        redraw();
      },
    ],
  ];
  // Sort by is a view setting of the box too: it orders the open tasks of the box, its day lists included.
  const sortItems = SORTS.map(o => [
    o.key === mode ? 'check' : 'blank',
    o.name,
    () => {
      if (o.key) tasks.sorts.set(top.title, o.key);
      else tasks.sorts.delete(top.title);
      saveTasksState();
      redraw();
    },
  ]);
  more.onclick = e => laneMenu(e, top, li, extra, sortItems);
  head.oncontextmenu = e => {
    e.preventDefault();
    laneMenu(e, top, li, extra, sortItems);
  };
  head.append(title, more);
  // New tasks go on top, like Google Tasks, into the box's own list with no day; the date box puts one on a day.
  const into = top;
  // Drag the title to move the list with its sublists: near the box's left or right edge it goes before or after
  // this box, in the middle it becomes this box's last sublist. A task dropped on the box joins the list new tasks go
  // to.
  head.draggable = true;
  head.ondragstart = e => {
    drag.v = { lane: top, li };
    e.dataTransfer.effectAllowed = 'move';
    box.classList.add('dragging');
  };
  head.ondragend = () => {
    box.classList.remove('dragging');
    drag.v = null;
    clearTaskDrop();
  };
  const zone = e => {
    const r = box.getBoundingClientRect(),
      edge = Math.min(60, r.width / 4);
    return e.clientX - r.left < edge
      ? 'before'
      : r.right - e.clientX < edge
        ? 'after'
        : top.level < 6
          ? 'into'
          : 'after';
  };
  box.ondragover = e => {
    const d = drag.v;
    if (!d || (d.lane && ownTree(lanes, d.li, li))) return;
    e.preventDefault();
    drag.zone = d.lane ? zone(e) : 'into';
    clearTaskDrop();
    box.classList.add(drag.zone === 'into' ? 'over' : 'drop-' + drag.zone);
  };
  box.ondragleave = e => {
    if (!box.contains(e.relatedTarget)) box.classList.remove('over', 'drop-before', 'drop-after');
  };
  box.ondrop = e => {
    e.preventDefault();
    clearTaskDrop();
    const d = drag.v;
    drag.v = null;
    if (d?.card) edit(K.moveCard(text, d.card, into, null, isComplete(s, into)));
    else if (d?.lane && !ownTree(lanes, d.li, li)) {
      const end = li + K.subtreeSize(lanes, li);
      moveBlock(lanes, d.li, drag.zone === 'before' ? li : end, drag.zone === 'into' ? top.level + 1 : top.level);
    }
  };
  const add = el('button', 'add');
  add.innerHTML = icon('addTask') + '<span>Add a task</span>';
  add.onclick = () =>
    inputIn(
      add,
      '',
      into === top ? 'Title, Enter to add, Esc to cancel' : `Title (goes to ${into.title}), Enter to add`,
      v => {
        startOffer(v);
        edit(K.addCard(text, into, v, true));
      },
      1,
    );
  box.append(head, add);
  // A section folded with its arrow shows only its name and open count; its own sublists hide with it.
  const inShut = l => !!l.parent && l.parent !== top && (tasks.shut.has(l.parent.title) || inShut(l.parent));
  if (grouped || mode) dateGroups(box, parts, inShut, lanes, s, drag, grouped, mode, sortItems);
  else
    for (const [lane, label] of parts) {
      if (inShut(lane)) continue;
      const open = lane.cards.filter(c => !c.checked);
      if (!open.length && !label) continue; // a named sublist shows even when empty
      if (label) box.append(sectionEl(lane, label, lanes, s, drag, open.length, sortItems));
      if (label && tasks.shut.has(lane.title)) continue;
      const list = el('div', 'cards');
      for (const c of open) list.append(taskEl(c, lane, s, drag));
      // A task dropped below the last task of a section goes to the end of that section's list.
      list.ondragover = e => {
        if (!drag.v?.card) return;
        e.preventDefault();
        e.stopPropagation();
        clearTaskDrop();
        box.classList.add('over');
      };
      list.ondrop = e => {
        if (!drag.v?.card) return;
        e.preventDefault();
        e.stopPropagation();
        clearTaskDrop();
        const d = drag.v.card;
        drag.v = null;
        edit(K.moveCard(text, d, lane, null, isComplete(s, lane)));
      };
      box.append(list);
    }
  const done = parts.flatMap(([lane]) => lane.cards.filter(c => c.checked).map(c => [c, lane]));
  if (done.length) {
    const open = tasks.openDone.has(top.title);
    const t = el('button', 'done-toggle' + (open ? ' open' : ''));
    t.innerHTML = icon('chevron') + `<span>Completed (${done.length})</span>`;
    t.onclick = () => {
      if (open) tasks.openDone.delete(top.title);
      else tasks.openDone.add(top.title);
      redraw();
    };
    box.append(t);
    if (open) for (const [c, lane] of done) box.append(taskEl(c, lane, s, drag));
  }
  if (ui.rename === li) {
    ui.rename = null;
    setTimeout(() => editLane(title, top));
  }
  return box;
}
