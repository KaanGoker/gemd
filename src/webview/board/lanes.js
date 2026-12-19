// @ts-check
// Small questions about the lists and cards of the current text, and the card search filter.
import * as K from '../../core/kanban.mjs';
import { root, text, today } from '../shared.js';
import { ui } from './state.js';

/**
 * @returns {Lane[]}
 */
export const boardLanes = () => K.parse(text).filter(l => !l.archive);

/**
 * @param {Lane} l
 * @returns {string}
 */
export const lanePath = l => (l.parent ? lanePath(l.parent) + ' / ' : '') + l.title;

/**
 * @param {KanbanSettings} s
 * @param {Lane} lane
 * @returns {boolean}
 */
export const isComplete = (s, lane) => (s['complete-lists'] || []).includes(lane.title);

/**
 * @param {Card} card
 * @returns {string}
 */
export const searchKey = card => [card.text, ...card.subs.map(x => x.text)].join(' ').toLowerCase();

/**
 * @returns {string}
 */
export const ddmmyy = () => {
  const [y, m, d] = today().split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

export function applyFilter() {
  const q = ui.query.toLowerCase();
  for (const c of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll('[data-search]')))
    c.hidden = !!q && !c.dataset.search.includes(q);
}
