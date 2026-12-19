// @ts-check
// Draws the board for the current text: picks the view and keeps the scroll spot.
import * as K from '../../core/kanban.mjs';
import { ui } from './state.js';
import { root, setText, text } from '../shared.js';
import { closeMenu } from './menu.js';
import { tableView } from './tableView.js';
import { tasksView } from './tasksView.js';
import { swimView } from './swimView.js';
import { boardView } from './boardView.js';
import { applyFilter } from './lanes.js';
import { bindRedraw } from './edit.js';
import { decorateBoard, rememberFocus } from './boardKeys.js';

export function showBoard() {
  if (ui.pending != null) {
    setText(ui.pending);
    ui.pending = null;
  }
  closeMenu();
  rememberFocus();
  const scroll = root.querySelector('.board, .table-view, .tasks-main');
  const pos = scroll ? [scroll.scrollLeft, scroll.scrollTop] : [0, 0];
  root.innerHTML = '';
  const s = K.settings(text),
    all = K.parse(text),
    lanes = all.filter(l => !l.archive);
  const kind = ['list', 'table', 'tasks'].includes(s['kanban-plugin']) ? s['kanban-plugin'] : 'board';
  root.className = 'board-root view-' + kind;
  if (kind === 'table') root.append(tableView(lanes, s));
  else if (kind === 'tasks') root.append(tasksView(lanes, s));
  else if (kind === 'board' && ui.swim) root.append(swimView(lanes, s));
  else root.append(boardView(all, lanes, s));
  for (const c of s['tag-colors'] || [])
    for (const t of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('.tag'))) {
      if (t.textContent === c.tagKey)
        Object.assign(t.style, { color: c.color || '', background: c.backgroundColor || '' });
    }
  const sc = root.querySelector('.board, .table-view, .tasks-main');
  [sc.scrollLeft, sc.scrollTop] = pos;
  applyFilter();
  decorateBoard();
}

bindRedraw(showBoard);
