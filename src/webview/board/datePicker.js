// @ts-check
// The Google-style date box of the tasks view (month grid, time, Remove, Cancel, Done) and setting a date on a card.
import * as K from '../../core/kanban.mjs';
import { text, today } from '../shared.js';
import { el, icon, iconBtn } from './dom.js';
import { edit } from './edit.js';
import { boardLanes } from './lanes.js';

// Google-style date box (tasks view only): a month grid, a time field, Remove, Cancel and Done.
let pickEl = null;

const closePick = () => {
  pickEl?.remove();
  pickEl = null;
};

addEventListener('mousedown', e => {
  if (pickEl && !pickEl.contains(/** @type {Node} */ (e.target))) closePick();
});

/**
 * @param {HTMLElement} anchor the button the picker opens under
 * @param {Card} card
 * @param {Lane} lane
 */
export function datePicker(anchor, card, lane) {
  closePick();
  const cur = K.dateOf(card.text);
  let sel = cur || K.dayOf(lane.title),
    [y, m] = (cur || today()).split('-').map(Number);
  const box = (pickEl = el('div', 'gpick'));
  box.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') closePick();
  };
  const head = el('div', 'ghead'),
    label = el('span');
  const prev = iconBtn('right', 'Previous month', 'nav prev'),
    next = iconBtn('right', 'Next month', 'nav');
  head.append(label, prev, next);
  const grid = el('div', 'ggrid');
  const time = el('input');
  time.type = 'time';
  time.value = K.timeOf(card.text)
    .padStart(5, '0')
    .replace(/^0{5}$/, '');
  const trow = el('label', 'gtime');
  trow.innerHTML = icon('clock');
  trow.append(time);
  const rm = el('button', 'glink', 'Remove'),
    cancel = el('button', 'glink', 'Cancel'),
    done = el('button', 'gdone', 'Done');
  rm.hidden = !cur;
  const foot = el('div', 'gfoot');
  foot.append(rm, el('span'), cancel, done);
  const iso = dt => dt.toISOString().slice(0, 10);
  const draw = () => {
    label.textContent = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    grid.innerHTML = '';
    for (const d of 'SMTWTFS') grid.append(el('span', 'dow', d));
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    for (let i = 0; i < 42; i++) {
      const dt = new Date(Date.UTC(y, m - 1, 1 - first + i)),
        d = iso(dt);
      const b = el(
        'button',
        'day' +
          (dt.getUTCMonth() !== m - 1 ? ' out' : '') +
          (d === today() ? ' today' : '') +
          (d === sel ? ' sel' : ''),
        String(dt.getUTCDate()),
      );
      b.onclick = () => {
        sel = d;
        draw();
      };
      grid.append(b);
    }
  };
  prev.onclick = () => {
    if (--m < 1) {
      m = 12;
      y--;
    }
    draw();
  };
  next.onclick = () => {
    if (++m > 12) {
      m = 1;
      y++;
    }
    draw();
  };
  const save = (d, t) => {
    closePick();
    setWhen(card, lane, d, t);
  };
  cancel.onclick = closePick;
  rm.onclick = () => save('', '');
  done.onclick = () => {
    if (sel) save(sel, time.value);
    else closePick();
  };
  draw();
  box.append(head, grid, trow, foot);
  document.body.append(box);
  const r = anchor.getBoundingClientRect(),
    w = box.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - w.width - 8)) + 'px';
  box.style.top = (r.bottom + 6 + w.height > innerHeight ? Math.max(8, r.top - w.height - 6) : r.bottom + 6) + 'px';
}

/**
 * A card in a day list (`DD/MM/YY`), or in a list that holds day lists (a week), moves to the day list of its new
 * date when one exists, like the /todo rule; a day-list card whose date is cleared goes back to the list above it.
 * @param {Card} card
 * @param {Lane} lane
 * @param {string} d the new date, '' to clear it
 * @param {string} t the new time, '' for none
 */
export function setWhen(card, lane, d, t) {
  edit(K.setWhen(text, card, d, t));
  const lanes = boardLanes(),
    own = lanes.find(l => l.start === lane.start) || lane,
    isDay = !!K.dayOf(own.title);
  const under = l => !!l.parent && (l.parent.start === own.start || under(l.parent));
  const target = d ? lanes.find(l => K.dayOf(l.title) === d && (isDay || under(l))) : isDay && own.parent;
  if (!target || target.start === own.start) return;
  const moved = lanes.flatMap(l => l.cards).find(c => c.start === card.start);
  if (moved) edit(K.moveCard(text, moved, target, null));
}
