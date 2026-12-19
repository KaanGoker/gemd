// @ts-check
// Keyboard on boards: arrow keys move focus between cards and lists, Enter edits, Space ticks, Ctrl+arrows move the
// card, `n` adds a card, Delete asks first. Works on the board, swim and tasks views. Cards and lists carry ARIA roles
// and labels; the focused card has a visible ring (media/features.css). The file is only touched through the same
// edits the mouse makes.
import * as K from '../../core/kanban.mjs';
import { moveTo, step } from '../../core/boardNav.mjs';
import { root, text } from '../shared.js';
import { boardLanes, isComplete } from './lanes.js';
import { edit } from './edit.js';
import { editCard } from './editors.js';

/** @typedef {{ r: number, c: number, i: number }} Pos */

const visible = (/** @type {Element} */ cell) =>
  /** @type {HTMLElement[]} */ ([...cell.children]).filter(n => n.matches('article.card') && !n.hidden);

// The cells that hold cards, in reading order, and how many columns one grid row has (a plain board: one row).
function cells() {
  const swim = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.swim-cell .cards')]);
  if (swim.length) return { list: swim, cols: root.querySelectorAll('.swim-head').length || 1, swim: true };
  const board = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.board .cards')]);
  if (board.length) return { list: board, cols: board.length, swim: false };
  const flat = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.tasks-main')]);
  return { list: flat, cols: 1, swim: false, tasks: true };
}

/** @param {HTMLElement} card @returns {HTMLElement[]} */
const cardsOf = card => {
  const t = cells();
  if (t.tasks) return /** @type {HTMLElement[]} */ ([...root.querySelectorAll('article.card')]).filter(n => !n.hidden);
  return visible(card.parentElement);
};

// Grid of counts and the position of a card in it.
function layout(/** @type {HTMLElement} */ card) {
  const t = cells();
  if (t.tasks) {
    const all = cardsOf(card);
    return { t, grid: [[all.length]], pos: { r: 0, c: 0, i: all.indexOf(card) }, at: () => all };
  }
  const grid = [];
  for (let k = 0; k < t.list.length; k += t.cols)
    grid.push(t.list.slice(k, k + t.cols).map(x => visible(x).length));
  const idx = t.list.indexOf(/** @type {HTMLElement} */ (card.parentElement));
  const pos = { r: Math.floor(idx / t.cols), c: idx % t.cols, i: visible(card.parentElement).indexOf(card) };
  return { t, grid, pos, at: (/** @type {Pos} */ p) => visible(t.list[p.r * t.cols + p.c]) };
}

// The model card and list for a card element.
function model(/** @type {HTMLElement} */ node) {
  const lanes = boardLanes(),
    start = Number(node.dataset.start);
  for (const lane of lanes) {
    const card = lane.cards.find(c => c.start === start);
    if (card) return { card, lane, lanes };
  }
  const arch = K.parse(text).find(l => l.archive);
  const card = arch?.cards.find(c => c.start === start);
  return card && arch ? { card, lane: arch, lanes } : null;
}

/**
 * Focus to restore after the board redraws (a keyboard move changes every offset).
 * @type {{ r: number, c: number, i: number } | null}
 */
let want = null;

export function rememberFocus() {
  const a = document.activeElement;
  const node = a instanceof HTMLElement ? a.closest('article.card') : null;
  if (!want && node instanceof HTMLElement && root.contains(node)) want = layout(node).pos;
}

// After a redraw: roving tabindex, ARIA, and the remembered focus back where it was.
export function decorateBoard() {
  const t = cells();
  const lanes = boardLanes();
  for (const sec of root.querySelectorAll('section.lane')) {
    const lane = lanes.find(l => String(l.start) === /** @type {HTMLElement} */ (sec).dataset.start);
    sec.setAttribute('role', 'group');
    if (lane) sec.setAttribute('aria-label', `List ${lane.title}`);
  }
  let first = true;
  for (const cell of t.list) {
    if (!t.tasks) cell.setAttribute('role', 'list');
    const sec = cell.closest('section.lane');
    const listName = sec?.querySelector('h3')?.textContent || '';
    const items = t.tasks ? [] : visible(cell);
    items.forEach((n, i) => label(n, listName, i + 1, items.length, first && i === 0));
    if (items.length) first = false;
  }
  if (t.tasks) {
    const all = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('article.card')]);
    all.forEach((n, i) => label(n, '', i + 1, all.length, i === 0));
  }
  if (want) {
    const p = want;
    want = null;
    const l = (() => {
      const probe = root.querySelector('article.card');
      return probe instanceof HTMLElement ? layout(probe) : null;
    })();
    if (l) {
      const col = l.t.tasks ? cardsOf(/** @type {HTMLElement} */ (root.querySelector('article.card'))) : l.at(p);
      const node = col[Math.min(p.i, col.length - 1)];
      if (node) {
        for (const n of root.querySelectorAll('article.card[tabindex="0"]')) n.setAttribute('tabindex', '-1');
        node.setAttribute('tabindex', '0');
        node.focus({ preventScroll: false });
      }
    }
  }
}

/**
 * @param {HTMLElement} n
 * @param {string} list
 * @param {number} i
 * @param {number} total
 * @param {boolean} tab
 */
function label(n, list, i, total, tab) {
  n.setAttribute('role', 'listitem');
  n.setAttribute('tabindex', tab ? '0' : '-1');
  const title = (n.querySelector('.body, .title')?.textContent || '').trim().slice(0, 120);
  const done = n.classList.contains('done') ? ', done' : '';
  n.setAttribute('aria-label', `${title}${done}${list ? `, list ${list}` : ''}, ${i} of ${total}`);
}

/** @param {HTMLElement} node */
function confirmDelete(node) {
  const m = model(node);
  if (!m || m.lane.archive) return;
  const bar = document.createElement('div');
  bar.className = 'kb-confirm';
  bar.setAttribute('role', 'alertdialog');
  bar.setAttribute('aria-label', 'Delete this card?');
  const q = document.createElement('span');
  q.textContent = 'Delete this card?';
  const yes = document.createElement('button');
  yes.textContent = 'Delete';
  const no = document.createElement('button');
  no.textContent = 'Cancel';
  const close = () => {
    bar.remove();
    node.focus();
  };
  yes.onclick = () => {
    const l = layout(node);
    want = l.pos;
    edit(K.deleteCard(text, m.card));
  };
  no.onclick = close;
  bar.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') close();
  };
  bar.append(q, yes, no);
  node.append(bar);
  yes.focus();
}

const DIRS = /** @type {Record<string, 'up' | 'down' | 'left' | 'right'>} */ ({
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
});

/** @param {KeyboardEvent} e */
function onKey(e) {
  const node = e.target;
  if (!(node instanceof HTMLElement) || !node.matches('article.card') || e.altKey || e.metaKey) return;
  const dir = DIRS[e.key];
  const l = layout(node);
  if (dir && !e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    const next = l.t.tasks ? l.pos : step(l.grid, l.pos, dir);
    const to = l.t.tasks
      ? cardsOf(node)[l.pos.i + (dir === 'down' ? 1 : dir === 'up' ? -1 : 0)]
      : l.at(next)[next.i];
    if (to) {
      node.setAttribute('tabindex', '-1');
      to.setAttribute('tabindex', '0');
      to.focus();
    }
    return;
  }
  if (dir && e.ctrlKey && !e.shiftKey) {
    e.preventDefault();
    if (l.t.swim || l.t.tasks) return;
    const m = model(node);
    if (!m || m.lane.archive) return;
    const counts = l.grid[0];
    const go = moveTo(counts, { c: l.pos.c, i: l.pos.i }, dir);
    if (!go) return;
    const target = l.t.list[go.c];
    const targetLane = model(/** @type {HTMLElement} */ (visible(target)[0] || node))?.lane;
    const secStart = Number(target.closest('section.lane')?.getAttribute('data-start'));
    const lane = m.lanes.find(x => x.start === secStart) || targetLane;
    if (!lane) return;
    const items = visible(target);
    const beforeEl = go.before == null ? null : items[go.before];
    const before = beforeEl ? model(beforeEl)?.card || null : null;
    want = { r: 0, c: go.focus.c, i: go.focus.i };
    edit(K.moveCard(text, m.card, lane, before, isComplete(K.settings(text), lane)));
    return;
  }
  if (e.ctrlKey || e.shiftKey) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    const m = model(node);
    if (m && !m.lane.archive) {
      want = l.pos;
      editCard(node, m.card);
    }
  } else if (e.key === ' ') {
    e.preventDefault();
    const m = model(node);
    if (m && m.card.checked !== null) {
      want = l.pos;
      edit(K.toggle(text, m.card.marker));
    }
  } else if (e.key === 'Delete') {
    e.preventDefault();
    confirmDelete(node);
  } else if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    const add = node.closest('section.lane')?.querySelector('button.add');
    if (add instanceof HTMLElement) add.click();
  }
}

root.addEventListener('keydown', onKey);
