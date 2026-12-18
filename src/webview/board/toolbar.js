// @ts-check
// The toolbar like Obsidian's: add list, archive completed cards, switch to text, search, view.
import * as K from '../../core/kanban.mjs';
import { el, icon, iconBtn } from './dom.js';
import { ui } from './state.js';
import { applyFilter, boardLanes } from './lanes.js';
import { root, text, vscode } from '../shared.js';
import { edit, redraw } from './edit.js';
import { menu } from './menu.js';

// Toolbar like Obsidian's: add list, archive completed cards, switch to text, search, view.
/**
 * @param {any} toggleMode
 * @returns {{ outline: any; show(kanban: any, board: any): void; }}
 */
export function toolbar(toggleMode) {
  const box = document.getElementById('bar');
  const q = el('input', 'search');
  q.type = 'search';
  q.placeholder = 'Search cards';
  q.hidden = true;
  q.oninput = () => {
    ui.query = q.value;
    applyFilter();
  };
  q.onkeydown = e => {
    if (e.key === 'Escape') {
      q.value = ui.query = '';
      q.hidden = true;
      applyFilter();
    }
  };
  const add = iconBtn('plus', 'Add a list');
  add.onclick = () => {
    const b = /** @type {HTMLElement | null} */ (root.querySelector('.add-lane'));
    if (b) {
      b.scrollIntoView({ inline: 'end' });
      b.click();
    }
  };
  const arch = iconBtn('archive', 'Archive completed cards');
  arch.onclick = () =>
    edit(
      K.archiveCards(
        text,
        boardLanes().flatMap(l => l.cards.filter(c => c.checked)),
      ),
    );
  const swap = iconBtn('text', 'Open as markdown');
  swap.onclick = toggleMode;
  const find = iconBtn('search', 'Search cards');
  find.onclick = () => {
    q.hidden = !q.hidden;
    if (!q.hidden) q.focus();
    else {
      q.value = ui.query = '';
      applyFilter();
    }
  };
  const eye = iconBtn('eye', 'View');
  eye.onclick = () => {
    const r = eye.getBoundingClientRect(),
      set = k => () => edit(K.setSetting(text, 'kanban-plugin', k));
    menu(r.left - 150, r.bottom + 4, [
      ['board', 'View as board', set('board')],
      ['text', 'View as list', set('list')],
      ['sort', 'View as table', set('table')],
      ['tasks', 'View as tasks', set('tasks')],
      '-',
      ...(['list', 'table', 'tasks'].includes(K.settings(text)['kanban-plugin'])
        ? []
        : [
            [
              'rows',
              ui.swim ? 'Hide swim lanes' : 'Swim lanes by tag',
              () => {
                ui.swim = !ui.swim;
                vscode.postMessage({ type: 'swimState', on: ui.swim });
                redraw();
              },
            ],
          ]),
      [
        'archive',
        ui.archive ? 'Hide archive' : 'Show archive',
        () => {
          ui.archive = !ui.archive;
          redraw();
        },
      ],
    ]);
  };
  const outline = iconBtn('outline', 'Outline');
  box.append(q, add, arch, swap, find, eye, outline);
  return {
    outline,
    show(kanban, board) {
      box.hidden = false;
      swap.hidden = !kanban;
      outline.hidden = board;
      add.hidden = arch.hidden = find.hidden = eye.hidden = !board;
      if (!board) q.hidden = true;
      swap.innerHTML = icon(board ? 'text' : 'board');
      swap.title = board ? 'Open as markdown' : 'Open as board';
    },
  };
}
