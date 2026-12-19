// @ts-check
// One task of the tasks view: circle, title, sub tasks, date chip, hover buttons, and the date offer after Add a task.
import * as K from '../../core/kanban.mjs';
import { el, icon, iconBtn } from './dom.js';
import { edit } from './edit.js';
import { esc, inline, root, text, today } from '../shared.js';
import { datePicker, setWhen } from './datePicker.js';
import { cardChanged } from '../review.js';
import { isComplete, searchKey } from './lanes.js';
import { clearTaskDrop } from './dragdrop.js';
import { editCard, inputIn } from './editors.js';
import { cardMenu } from './menus.js';

function circle(card) {
  if (card.checked === null) return el('span', 'circle none');
  const b = el('button', 'circle');
  b.innerHTML = icon('check');
  b.title = card.checked ? 'Mark not done' : 'Mark done';
  b.onclick = () => edit(K.toggle(text, card.marker));
  return b;
}

/**
 * After "Add a task": Today, Tomorrow and Pick date sit under the new task for 5 seconds. Untouched, the task keeps
 * no date; a choice sets it. `offer` survives re-renders until it is chosen or the time is up.
 * @type {{ title: string, timer?: ReturnType<typeof setTimeout> } | null}
 */
let offer = null;

/**
 * @param {string} title
 */
export const startOffer = title => {
  clearTimeout(offer?.timer);
  const o = (offer = /** @type {NonNullable<typeof offer>} */ ({ title: title.replace(/\s*\n\s*/g, ' ').trim() }));
  o.timer = setTimeout(() => {
    if (offer === o) {
      offer = null;
      root.querySelector('.offer')?.remove();
    }
  }, 5000);
};

const endOffer = () => {
  clearTimeout(offer?.timer);
  offer = null;
  root.querySelector('.offer')?.remove();
};

function offerEl(card, lane) {
  const bar = el('div', 'offer');
  const plus = n => {
    const d = new Date(today() + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  for (const [name, d] of [
    ['Today', today()],
    ['Tomorrow', plus(1)],
  ]) {
    const b = el('button', 'chip', name);
    b.onclick = () => {
      endOffer();
      setWhen(card, lane, d, '');
    };
    bar.append(b);
  }
  const other = el('button', 'chip', 'Pick date');
  other.onclick = () => {
    endOffer();
    datePicker(other, card, lane);
  };
  bar.append(other);
  return bar;
}

/**
 * In a sorted box a task takes no drop of its own (its place comes from the sort): the drop falls through to its list.
 * @param {Card} card
 * @param {Lane} lane
 * @param {KanbanSettings} s
 * @param {Drag} drag
 * @param {boolean} [sorted=false]
 * @returns {HTMLElement}
 */
export function taskEl(card, lane, s, drag, sorted = false) {
  const node = el('article', 'card task' + (card.checked ? ' done' : ''));
  node.dataset.start = String(card.start);
  if (cardChanged(text, card)) node.classList.add('changed');
  node.dataset.search = searchKey(card);
  // Drag a task onto another task to put it before that one, in that task's list.
  node.draggable = true;
  node.ondragstart = e => {
    e.stopPropagation();
    drag.v = { card };
    e.dataTransfer.effectAllowed = 'move';
    node.classList.add('dragging');
  };
  node.ondragend = () => {
    node.classList.remove('dragging');
    drag.v = null;
    clearTaskDrop();
  };
  node.ondragover = e => {
    if (!drag.v?.card || sorted) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    node.classList.add('over');
  };
  node.ondragleave = () => node.classList.remove('over');
  node.ondrop = e => {
    if (!drag.v?.card || sorted) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    const d = drag.v.card;
    drag.v = null;
    if (d.start !== card.start) edit(K.moveCard(text, d, lane, card, isComplete(s, lane)));
  };
  node.ondblclick = e => {
    if (!/** @type {Element} */ (e.target).closest('a,button')) editCard(node, card);
  };
  const body = el('div', 'body');
  const title = el('div', 'title');
  title.innerHTML = inline(K.withoutDate(card.text).replace(/\s\^[\w-]+$/, ''));
  body.append(title);
  for (const sub of card.subs) {
    const row = el('div', 'sub' + (sub.checked ? ' done' : ''));
    const span = el('span');
    span.innerHTML = inline(sub.text);
    row.append(circle(sub), span);
    body.append(row);
  }
  // A card in a day list shows that day like a due date, Google style.
  const due = K.dateOf(card.text) || K.dayOf(lane.title),
    at = K.timeOf(card.text);
  if (due) {
    const chip = el('button', 'chip' + (due < today() && !card.checked ? ' past' : ''));
    chip.innerHTML = icon('clock') + `<span>${esc(K.dueLabel(due, today()) + (at ? ', ' + at : ''))}</span>`;
    chip.title = 'Change date';
    chip.onclick = () => datePicker(chip, card, lane);
    body.append(chip);
  }
  if (offer && !due && !card.checked && K.withoutDate(card.text) === offer.title) body.append(offerEl(card, lane));
  const date = iconBtn('date', due ? 'Change date' : 'Add date', 'more pick');
  date.onclick = () => datePicker(date, card, lane);
  const addSub = () => {
    const spot = el('div');
    body.insertBefore(spot, body.querySelector('.chip'));
    inputIn(spot, '', 'Subtask, Enter to add, Esc to cancel', v => edit(K.addSub(text, card, v)), 1);
  };
  /** @type {MenuItem[]} */
  const extra = card.checked ? [] : [['plus', 'Add a subtask', addSub], '-'];
  node.oncontextmenu = e => cardMenu(e, lane, card, s, extra);
  const more = iconBtn('dots', 'Card menu (or right-click)', 'more');
  more.onclick = e => cardMenu(e, lane, card, s, extra);
  // One click to a subtask on hover, next to the date button, instead of the long way through the menu.
  const subBtn = card.checked ? [] : [iconBtn('plus', 'Add a subtask', 'more subadd')];
  if (subBtn[0]) subBtn[0].onclick = addSub;
  node.append(circle(card), body, ...subBtn, date, more);
  return node;
}
