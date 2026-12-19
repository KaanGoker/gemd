// @ts-check
// Swim lanes: the lists stay columns and every tag gets a row.
import * as K from '../../core/kanban.mjs';
import { el } from './dom.js';
import { boardLanes, isComplete, lanePath } from './lanes.js';
import { retag, swimDrop, swimGrid } from '../../core/swim.mjs';
import { edit } from './edit.js';
import { follow, text } from '../shared.js';
import { cardEl } from './card.js';
import { inputIn } from './editors.js';

/**
 * Swim lanes: the lists stay columns and every tag gets a row; a card sits in the row of its first tag (No tag: none).
 * Dropping a card in another list moves it, in another row gives it that row's tag as its first tag.
 * @param {Lane[]} lanes
 * @param {KanbanSettings} s
 * @returns {HTMLElement}
 */
export function swimView(lanes, s) {
  const wrap = el('div', 'board swimboard'),
    grid = el('div', 'swim-grid'),
    shared = { v: null };
  if (s['lane-width']) wrap.style.setProperty('--lane', s['lane-width'] + 'px');
  grid.style.gridTemplateColumns = `repeat(${lanes.length || 1}, var(--lane))`;
  grid.replaceChildren(
    ...lanes.map(lane => {
      const h = el('div', 'swim-head');
      h.append(el('h3', null, lanePath(lane)), el('small', null, String(lane.cards.length)));
      return h;
    }),
  );
  // Cards are found again by index after the first edit, which moves every offset.
  const drop = (lane, li, row, before) => {
    const d = shared.v;
    shared.v = null;
    if (!d?.card) return;
    const src = lanes.findIndex(l => l.cards.some(c => c.start === d.card.start));
    if (src < 0) return;
    const ci = lanes[src].cards.findIndex(c => c.start === d.card.start),
      bi = before ? lane.cards.findIndex(c => c.start === before.start) : -1;
    const plan = swimDrop(d.card, lanes[src], lane, row.tag, before);
    if (plan.tag !== undefined) edit(retag(text, d.card, plan.tag));
    if (!plan.move) return;
    const now = boardLanes(),
      card = now[src].cards[ci],
      target = now[li];
    if (card && target) edit(K.moveCard(text, card, target, bi >= 0 ? target.cards[bi] : null, isComplete(s, target)));
  };
  for (const row of swimGrid(lanes)) {
    const label = el('div', 'swim-label');
    label.append(
      el('span', row.tag ? 'tag' : 'swim-none', row.label),
      el('small', null, String(row.cells.reduce((n, c) => n + c.length, 0))),
    );
    grid.append(label);
    lanes.forEach((lane, li) => {
      const cell = el('div', 'swim-cell'),
        list = el('div', 'cards');
      /** @type {Pick<Drag, 'v' | 'drop'>} */
      const proxy = {
        get v() {
          return shared.v;
        },
        set v(x) {
          shared.v = x;
        },
        drop: (_l, _i, before) => drop(lane, li, row, before),
      };
      for (const card of row.cells[li]) list.append(cardEl(card, lane, li, s, proxy));
      const add = el('button', 'add', '+ Add a card');
      add.title = row.tag ? `New card in ${lane.title} with ${row.tag}` : `New card in ${lane.title}`;
      add.onclick = () =>
        inputIn(add, '', 'Card title, Enter to add, Esc to cancel', v =>
          edit(
            K.addCard(
              text,
              lane,
              row.tag ? `${v.replace(/\s*\n\s*/g, ' ').trim()} ${row.tag}` : v,
              s['new-card-insertion-method'] === 'prepend',
            ),
          ),
        );
      cell.append(list, add);
      cell.ondragover = e => {
        if (shared.v?.card) {
          e.preventDefault();
          cell.classList.add('over');
        }
      };
      cell.ondragleave = e => {
        if (!cell.contains(/** @type {Node | null} */ (e.relatedTarget))) cell.classList.remove('over');
      };
      cell.ondrop = e => {
        e.preventDefault();
        cell.classList.remove('over');
        proxy.drop(lane, li, null);
      };
      grid.append(cell);
    });
  }
  wrap.append(grid);
  wrap.onclick = e => {
    const a = /** @type {Element} */ (e.target).closest('a[data-target],a[data-href]');
    if (a) follow(a);
  };
  return wrap;
}
