// @ts-check
// A Base as cards: a cover (an image, a web image or a color from the image property), the note's name, and its
// properties underneath.
import { el, icon } from '../board/dom.js';
import { drawCell } from './cell.js';

function cover(result, row) {
  const img = row.image;
  if (!img) return null;
  const box = el('div', 'bs-cover');
  box.style.aspectRatio = String(result.imageAspectRatio ? 1 / result.imageAspectRatio : 1);
  if (img.kind === 'color') box.style.background = img.value;
  else {
    const i = el('img');
    i.src = img.value;
    i.alt = '';
    i.loading = 'lazy';
    i.style.objectFit = result.imageFit === 'contain' ? 'contain' : 'cover';
    box.append(i);
  }
  return box;
}

function card(result, row, api) {
  const node = el('article', 'bs-card');
  const c = cover(result, row);
  if (c) node.append(c);
  const body = el('div', 'bs-card-body');
  const title = el('a', 'bs-link bs-name', row.title);
  title.onclick = e => {
    e.stopPropagation();
    api.open(row.path);
  };
  body.append(title);
  result.columns.forEach((col, i) => {
    if (['file.name', 'file.basename'].includes(col.id) || row.cells[i].t === 'empty') return;
    const line = el('div', 'bs-prop'),
      v = el('span', 'bs-prop-v');
    line.append(el('span', 'bs-prop-k', col.label), v);
    drawCell(v, row.cells[i], col, row, row.raw[i], api);
    body.append(line);
  });
  node.append(body);
  node.onclick = () => api.open(row.path);
  return node;
}

/**
 * @param {import('../../core/bases/run.mjs').BaseResult} result
 * @param {BaseApi} api
 * @param {Set<string>} folded
 * @returns {HTMLElement}
 */
export function renderCards(result, api, folded) {
  const wrap = el('div', 'bs-cards-wrap');
  for (const g of result.groups) {
    const shut = g.label !== null && folded.has(g.label);
    if (g.label !== null) {
      const h = el('div', 'bs-group');
      h.innerHTML = `${icon(shut ? 'right' : 'chevron')}<b></b><small></small>`;
      h.querySelector('b').textContent = g.label;
      h.querySelector('small').textContent = String(g.rows.length);
      h.onclick = () => api.fold(g.label);
      wrap.append(h);
    }
    if (shut) continue;
    const grid = el('div', 'bs-cards');
    grid.style.setProperty('--bs-card', `${result.cardSize || 200}px`);
    for (const row of g.rows) grid.append(card(result, row, api));
    wrap.append(grid);
  }
  return wrap;
}
