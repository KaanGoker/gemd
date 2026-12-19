// @ts-check
// One cell of a Base: the value drawn by its kind, and the small editor that opens when a property cell is clicked.
import { el } from '../board/dom.js';

const NAME_COLUMNS = new Set(['file.name', 'file.basename', 'file.path']);

// The text an editable cell starts with: the property as it is written in the note.
const editText = raw => (Array.isArray(raw) ? raw.join(', ') : raw === null || raw === undefined ? '' : String(raw));

function value(cell, api) {
  switch (cell.t) {
    case 'empty':
      return null;
    case 'list': {
      const box = el('span', 'bs-list');
      for (const c of cell.v) box.append(value(c, api) || '');
      return box;
    }
    case 'link': {
      const a = el('a', 'bs-link', cell.v);
      a.onclick = e => {
        e.stopPropagation();
        api.open(cell.path);
      };
      return a;
    }
    case 'unsupported': {
      const s = el('span', 'bs-unsupported', `unsupported: ${cell.v}`);
      s.title = cell.reason || '';
      return s;
    }
    case 'bool': {
      const b = el('input');
      b.type = 'checkbox';
      b.checked = !!cell.v;
      b.disabled = true;
      return b;
    }
    default: {
      const s = String(cell.v);
      return el('span', /^#[^\s#]/.test(s) ? 'bs-tag' : cell.t === 'number' || cell.t === 'date' ? 'bs-num' : 'bs-text', s);
    }
  }
}

/**
 * Draw `cell` (column `col`, row `row`, raw property value `raw`) into `td`. A property cell edits on click; the
 * file name opens the note.
 * @param {HTMLElement} td
 * @param {import('../../core/bases/cells.mjs').Cell} cell
 * @param {import('../../core/bases/run.mjs').Column} col
 * @param {import('../../core/bases/run.mjs').Row} row
 * @param {PropValue} raw
 * @param {Pick<BaseApi, 'open' | 'set'>} api
 */
export function drawCell(td, cell, col, row, raw, api) {
  td.replaceChildren();
  if (NAME_COLUMNS.has(col.id)) {
    const a = el('a', 'bs-link bs-name', col.id === 'file.path' ? String(cell.v) : row.title);
    a.onclick = e => {
      e.stopPropagation();
      api.open(row.path);
    };
    td.append(a);
    return;
  }
  const v = value(cell, api);
  if (v) td.append(v);
  if (col.key === null) return;
  td.classList.add('bs-edit');
  const box = /** @type {HTMLInputElement | null} */ (td.querySelector('input[type=checkbox]'));
  if (box) {
    // A checkbox property toggles in place.
    box.disabled = false;
    box.onclick = e => {
      e.stopPropagation();
      api.set(row.path, col.key, { value: box.checked });
    };
    return;
  }
  td.onclick = e => {
    if (/** @type {Element} */ (e.target).closest('a, input')) return;
    e.stopPropagation();
    editCell(td, cell, col, row, raw, api);
  };
}

function editCell(td, cell, col, row, raw, api) {
  const input = el('input', 'bs-input');
  input.value = editText(raw);
  input.placeholder = Array.isArray(raw) ? 'a, b, c' : '';
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    if (ok && input.value !== editText(raw)) api.set(row.path, col.key, { typed: input.value });
    else drawCell(td, cell, col, row, raw, api);
  };
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  };
  input.onblur = () => finish(true);
  td.onclick = null;
  td.replaceChildren(input);
  input.focus();
  input.select();
}
