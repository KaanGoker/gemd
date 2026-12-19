// @ts-check
// The rows of the properties form: one editor per type. Values are set with textContent and input values only, never
// as HTML, so a hostile note cannot put markup on the page.
import { el } from '../board/dom.js';

/** @typedef {import('../../core/propsForm.mjs').PropRow} PropRow */
/**
 * @typedef {{ set(key: string, value: PropValue): void, list(key: string, items: PropScalar[]): void,
 *   remove(key: string): void, readOnly: boolean }} Api
 */

const TYPES = {
  text: 'Text',
  number: 'Number',
  checkbox: 'Checkbox',
  date: 'Date',
  datetime: 'Date and time',
  list: 'List',
  complex: 'Other',
};

/**
 * An input that commits on Enter or when it loses focus, and puts the old value back on Escape.
 * @param {HTMLInputElement} input
 * @param {string} start
 * @param {(v: string) => void} commit
 */
function committing(input, start, commit) {
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    if (input.value !== start) commit(input.value);
  };
  input.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') input.blur();
    else if (e.key === 'Escape') {
      input.value = start;
      input.blur();
    }
  });
  input.addEventListener('blur', finish);
}

/**
 * @param {PropRow} row
 * @param {Api} api
 * @returns {HTMLElement}
 */
function editor(row, api) {
  const { key, type } = row,
    ro = api.readOnly;
  if (type === 'complex') {
    const c = el('code', 'pf-complex', String(row.value).split('\n')[0]);
    c.title = 'Open the source to change this one';
    return c;
  }
  if (type === 'list') {
    const box = el('div', 'pf-chips'),
      items = /** @type {PropScalar[]} */ (row.value);
    items.forEach((v, i) => {
      const chip = el('span', 'pf-chip', String(v));
      if (!ro) {
        const x = el('button', 'pf-chip-x', '×');
        x.title = 'Remove';
        x.setAttribute('aria-label', `Remove ${v}`);
        x.onclick = () => api.list(key, items.filter((_, j) => j !== i));
        chip.append(x);
      }
      box.append(chip);
    });
    if (!ro) {
      const add = /** @type {HTMLInputElement} */ (el('input', 'pf-chip-in'));
      add.placeholder = items.length ? '' : 'Add';
      add.dataset.pfocus = key;
      add.setAttribute('aria-label', `Add to ${key}`);
      add.addEventListener('keydown', e => {
        e.stopPropagation();
        const t = add.value.trim().replace(/,$/, '').trim();
        if ((e.key === 'Enter' || e.key === ',') && t) {
          e.preventDefault();
          api.list(key, [...items, t]);
        } else if (e.key === 'Backspace' && !add.value && items.length) api.list(key, items.slice(0, -1));
      });
      box.append(add);
    }
    return box;
  }
  const input = /** @type {HTMLInputElement} */ (el('input', 'pf-in pf-in-' + type));
  input.disabled = ro;
  input.setAttribute('aria-label', key);
  if (type === 'checkbox') {
    input.type = 'checkbox';
    input.checked = row.value === true;
    input.onchange = () => api.set(key, input.checked);
    return input;
  }
  const shown = row.value == null ? '' : String(row.value);
  input.value = shown;
  if (type === 'number') {
    input.type = 'number';
    committing(input, shown, v => (v.trim() !== '' && Number.isFinite(Number(v)) ? api.set(key, Number(v)) : (input.value = shown)));
  } else if (type === 'date' || type === 'datetime') {
    input.type = type === 'date' ? 'date' : 'datetime-local';
    input.onchange = () => api.set(key, input.value);
  } else {
    input.type = 'text';
    committing(input, shown, v => api.set(key, v));
  }
  return input;
}

/**
 * One row: type mark, key, editor, remove button.
 * @param {PropRow} row
 * @param {Api} api
 * @returns {HTMLElement}
 */
export function propRow(row, api) {
  const r = el('div', 'pf-row');
  r.setAttribute('role', 'group');
  r.setAttribute('aria-label', row.key);
  r.dataset.pkey = row.key;
  const mark = el('span', 'pf-type');
  mark.dataset.t = row.type;
  mark.title = TYPES[row.type];
  const key = el('span', 'pf-key', row.key);
  key.title = row.key;
  r.append(mark, key, editor(row, api));
  if (!api.readOnly) {
    const del = el('button', 'pf-del', '×');
    del.title = 'Remove property';
    del.setAttribute('aria-label', `Remove ${row.key}`);
    del.onclick = () => api.remove(row.key);
    r.append(del);
  }
  return r;
}

/**
 * The "add property" line: a name, a type and an Add button.
 * @param {(key: string, type: string) => string | void} add returns an error text to show, or nothing
 * @returns {HTMLElement}
 */
export function addRow(add) {
  const box = el('div', 'pf-add');
  const open = el('button', 'pf-add-btn', '+ Property');
  open.onclick = () => {
    const name = /** @type {HTMLInputElement} */ (el('input', 'pf-add-key')),
      type = /** @type {HTMLSelectElement} */ (el('select', 'pf-add-type')),
      go = el('button', 'pf-add-go', 'Add'),
      msg = el('span', 'pf-add-msg');
    name.placeholder = 'name';
    name.setAttribute('aria-label', 'Property name');
    for (const t of ['text', 'number', 'checkbox', 'date', 'list']) type.append(new Option(TYPES[t], t));
    const submit = () => {
      const err = add(name.value.trim(), type.value);
      if (err) msg.textContent = err;
    };
    go.onclick = submit;
    name.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') box.replaceChildren(open);
    });
    box.replaceChildren(name, type, go, msg);
    name.focus();
  };
  box.append(open);
  return box;
}
