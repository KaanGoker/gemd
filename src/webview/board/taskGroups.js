// @ts-check
// Grouped and sorted boxes of the tasks view: runs of tasks under Today, Tomorrow and After headings.
import * as K from '../../core/kanban.mjs';
import { text, today } from '../shared.js';
import { GROUPS, groupByDate, plusDays } from '../../core/dategroups.mjs';
import { sectionEl } from './taskSection.js';
import { saveTasksState, tasks } from './state.js';
import { sortTasks } from '../../core/tasksort.mjs';
import { clearTaskDrop } from './dragdrop.js';
import { edit, redraw } from './edit.js';
import { isComplete } from './lanes.js';
import { setWhen } from './datePicker.js';
import { el, iconBtn } from './dom.js';
import { taskEl } from './taskItem.js';

/**
 * Grouped box: the box's own tasks and its day lists form one run, each named section starts its own run (its day
 * lists join it). A run shows its undated tasks first with no heading, then Today (with overdue), Tomorrow and After.
 * Dropping a task on Today or Tomorrow sets that date, the user's choice; After takes no drop, it names no day.
 * Not grouped but sorted (`mode`): each run is one list in sort order. Grouped and sorted: the sort applies inside
 * each group. A sorted run takes drops on its list only: a task goes to the end of the run's list (no reorder).
 * @param {HTMLElement} box
 * @param {[Lane, string][]} parts each list with its section name ('' for the box's own and day lists)
 * @param {(lane: Lane) => boolean} inShut whether a folded section hides the list
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @param {Drag} drag
 * @param {boolean} [grouped=true]
 * @param {string} [mode='']
 * @param {MenuItem[] | null} [sortItems=null]
 */
export function dateGroups(box, parts, inShut, lanes, s, drag, grouped = true, mode = '', sortItems = null) {
  const runs = [];
  for (const [lane, label] of parts) {
    if (inShut(lane)) continue;
    if (label || !runs.length) runs.push({ lane, label, items: [] });
    runs.at(-1).items.push(...lane.cards.filter(c => !c.checked).map(c => ({ c, lane })));
  }
  const now = today(),
    dayFor = { '': null, today: now, tomorrow: plusDays(now, 1), after: null };
  const dueOf = x => K.dateOf(x.c.text) || K.dayOf(x.lane.title);
  const whenOf = x => {
    const d = dueOf(x),
      t = K.timeOf(x.c.text);
    return d && t ? d + ' ' + t.padStart(5, '0') : d;
  };
  const titleOf = x => K.withoutDate(x.c.text);
  for (const run of runs) {
    if (run.label)
      box.append(
        sectionEl(run.lane, run.label, lanes, s, drag, run.lane.cards.filter(c => !c.checked).length, sortItems),
      );
    if (run.label && tasks.shut.has(run.lane.title)) continue;
    const gs = grouped ? groupByDate(run.items, dueOf, now) : run.items.length ? [{ key: '', items: run.items }] : [];
    for (const g of gs) {
      if (mode) g.items = sortTasks(g.items, mode, whenOf, titleOf);
      const d = dayFor[g.key],
        key = run.lane.title + '\n' + g.key,
        closed = tasks.gshut.has(key),
        takes = !g.key || !!d;
      const over = (e, target) => {
        if (!drag.v?.card) return;
        e.stopPropagation();
        if (!takes) return;
        e.preventDefault();
        clearTaskDrop();
        target.classList.add('over');
      };
      // Undated: to the end of the run's list. Today or Tomorrow: setWhen, which also moves a day-list card.
      const drop = e => {
        if (!drag.v?.card || !takes) return;
        e.preventDefault();
        e.stopPropagation();
        clearTaskDrop();
        const c = drag.v.card,
          own = lanes.find(l => l.cards.some(x => x.start === c.start));
        drag.v = null;
        if (!d) {
          if (!(mode && run.items.some(x => x.c.start === c.start)))
            edit(K.moveCard(text, c, run.lane, null, isComplete(s, run.lane)));
        } else if (own) setWhen(c, own, d, K.timeOf(c.text));
      };
      if (g.key) {
        const head = el('div', 'gsec ggroup' + (closed ? ' shut' : ''));
        const fold = iconBtn('chevron', closed ? 'Expand' : 'Collapse', 'fold');
        head.onclick = () => {
          if (closed) tasks.gshut.delete(key);
          else tasks.gshut.add(key);
          saveTasksState();
          redraw();
        };
        head.append(
          fold,
          el('span', null, GROUPS.find(x => x.key === g.key).name),
          el('small', null, String(g.items.length)),
        );
        head.ondragover = e => over(e, head);
        head.ondragleave = () => head.classList.remove('over');
        head.ondrop = drop;
        box.append(head);
        if (closed) continue;
      }
      const list = el('div', 'cards');
      for (const x of g.items) list.append(taskEl(x.c, x.lane, s, drag, !!mode));
      list.ondragover = e => over(e, box);
      list.ondrop = drop;
      box.append(list);
    }
  }
}
