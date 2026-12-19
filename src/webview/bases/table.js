// @ts-check
// A Base as a table: columns from the view, a header click sorts the view (only here, the file is not touched),
// groups fold, a click on the name or a plain cell opens the note, a click on a property cell edits it.
import { el, icon } from '../board/dom.js';
import { drawCell } from './cell.js';

function head(result, api) {
  const thead = el('thead'),
    tr = el('tr');
  result.columns.forEach(col => {
    const th = el('th');
    const on = result.sort?.id === col.id ? result.sort.dir : null;
    th.append(el('span', null, col.label));
    if (on) {
      const arrow = el('span', 'bs-arrow');
      arrow.innerHTML = icon(on === 'ASC' ? 'up' : 'down');
      th.append(arrow);
    }
    th.title = 'Sort by this column';
    th.onclick = () => api.sort(col.id);
    tr.append(th);
  });
  thead.append(tr);
  return thead;
}

function bodyRow(result, row, api) {
  const tr = el('tr');
  result.columns.forEach((col, i) => {
    const td = el('td');
    drawCell(td, row.cells[i], col, row, row.raw[i], api);
    tr.append(td);
  });
  tr.onclick = () => api.open(row.path);
  return tr;
}

/**
 * @param {import('../../core/bases/run.mjs').BaseResult} result
 * @param {BaseApi} api
 * @param {Set<string>} folded group labels that are folded
 * @returns {HTMLElement}
 */
export function renderTable(result, api, folded) {
  const wrap = el('div', 'bs-table-wrap'),
    table = el('table', 'bs-table');
  table.append(head(result, api));
  for (const g of result.groups) {
    const tbody = el('tbody');
    const shut = g.label !== null && folded.has(g.label);
    if (g.label !== null) {
      const tr = el('tr', 'bs-group'),
        td = el('td');
      td.colSpan = result.columns.length;
      td.innerHTML = `${icon(shut ? 'right' : 'chevron')}<b></b><small></small>`;
      td.querySelector('b').textContent = g.label;
      td.querySelector('small').textContent = String(g.rows.length);
      td.onclick = () => api.fold(g.label);
      tr.append(td);
      tbody.append(tr);
    }
    if (!shut) for (const row of g.rows) tbody.append(bodyRow(result, row, api));
    table.append(tbody);
  }
  wrap.append(table);
  return wrap;
}
