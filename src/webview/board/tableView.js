// @ts-check
// The table view: one row per card.
import * as K from '../../core/kanban.mjs';
import { el } from './dom.js';
import { lanePath, searchKey } from './lanes.js';
import { cardMenu } from './menus.js';
import { edit } from './edit.js';
import { inline, text } from '../shared.js';

/**
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @returns {HTMLElement}
 */
export function tableView(lanes, s) {
  const wrap = el('div', 'table-view');
  const table = el('table');
  table.innerHTML = '<thead><tr><th></th><th>Card</th><th>List</th><th>Date</th><th>Tags</th></tr></thead>';
  const body = table.createTBody();
  for (const lane of lanes)
    for (const card of lane.cards) {
      const tr = body.insertRow();
      tr.dataset.search = searchKey(card);
      tr.oncontextmenu = e => cardMenu(e, lane, card, s);
      const box = el('input');
      box.type = 'checkbox';
      box.checked = !!card.checked;
      box.hidden = card.checked === null;
      box.onclick = () => edit(K.toggle(text, card.marker));
      tr.insertCell().append(box);
      const c = tr.insertCell();
      c.innerHTML = inline(
        card.text
          .replace(K.TAG, '$1')
          .replace(/\s*@\{[^}]*\}/g, '')
          .trim(),
      );
      if (card.checked) c.className = 'done';
      tr.insertCell().textContent = lanePath(lane);
      tr.insertCell().innerHTML = inline(K.dateOf(card.text) ? `@{${K.dateOf(card.text)}}` : '');
      tr.insertCell().innerHTML = inline(K.tagsOf(card.text).join(' '));
    }
  wrap.append(table);
  return wrap;
}
