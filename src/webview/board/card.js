// @ts-check
// One card of the board view: checkbox, text, sub items with progress, drag handlers.
import * as K from '../../core/kanban.mjs';
import { el, iconBtn } from './dom.js';
import { cardChanged } from '../review.js';
import { inline, text } from '../shared.js';
import { searchKey } from './lanes.js';
import { cardMenu } from './menus.js';
import { editCard } from './editors.js';
import { edit } from './edit.js';

/**
 * @param {Card} card
 * @param {Lane} lane
 * @param {number} li
 * @param {KanbanSettings} s
 * @param {Pick<Drag, 'v' | 'drop'>} drag
 * @returns {HTMLElement}
 */
export function cardEl(card, lane, li, s, drag) {
  const node = el('article', 'card' + (card.checked ? ' done' : ''));
  node.dataset.start = String(card.start);
  if (cardChanged(text, card)) node.classList.add('changed');
  node.dataset.search = searchKey(card);
  node.draggable = true;
  node.ondragstart = e => {
    e.stopPropagation();
    drag.v = { card };
    node.classList.add('dragging');
  };
  node.ondragend = () => node.classList.remove('dragging');
  node.ondragover = e => {
    if (drag.v?.card) {
      e.preventDefault();
      node.classList.add('over');
    }
  };
  node.ondragleave = () => node.classList.remove('over');
  node.ondrop = e => {
    if (!drag.v?.card) return;
    e.preventDefault();
    e.stopPropagation();
    drag.drop(lane, li, card);
  };
  node.oncontextmenu = e => cardMenu(e, lane, card, s);
  node.ondblclick = e => {
    if (!lane.archive && !/** @type {Element} */ (e.target).closest('a,input')) editCard(node, card);
  };
  const row = el('div', 'row');
  if (card.checked !== null && s['show-checkboxes'] !== false) {
    const box = el('input');
    box.type = 'checkbox';
    box.checked = card.checked;
    box.onclick = () => edit(K.toggle(text, card.marker));
    row.append(box);
  }
  const body = el('div', 'body');
  body.innerHTML = inline(card.text.replace(/\s\^[\w-]+$/, ''));
  const more = iconBtn('dots', 'Card menu (or right-click)', 'more');
  more.onclick = e => cardMenu(e, lane, card, s);
  row.append(body, more);
  node.append(row);
  if (card.subs.length) {
    const ul = el('ul');
    for (const sub of card.subs) {
      const item = el('li', sub.checked ? 'done' : '');
      if (sub.checked !== null) {
        const b = el('input');
        b.type = 'checkbox';
        b.checked = sub.checked;
        b.onclick = () => edit(K.toggle(text, sub.marker));
        item.append(b);
      }
      const span = el('span');
      span.innerHTML = inline(sub.text);
      item.append(span);
      ul.append(item);
    }
    const n = card.subs.filter(x => x.checked !== null),
      d = n.filter(x => x.checked).length;
    if (n.length) {
      const bar = el('div', 'progress');
      bar.style.setProperty('--p', String(d / n.length));
      bar.title = `${d} of ${n.length} done`;
      node.append(bar);
    }
    node.append(ul);
  }
  return node;
}
