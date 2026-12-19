// @ts-check
// A Base shown in a page or inside a note: asks the host for the result of its current view and sort, draws it with
// the view switcher, notes about what could not be shown, and the table or cards.
import { vscode } from '../shared.js';
import { el } from '../board/dom.js';
import { renderTable } from './table.js';
import { renderCards } from './cards.js';

let seq = 0;
const mounts = new Map();

function switcher(result, api) {
  const top = el('div', 'bs-top');
  if (result.views.length > 1) {
    const tabs = el('div', 'bs-tabs');
    result.views.forEach((v, i) => {
      const b = el('button', 'bs-tab' + (i === result.view ? ' on' : ''), v.name);
      b.onclick = () => api.select(i);
      tabs.append(b);
    });
    top.append(tabs);
  }
  return top.childElementCount ? top : null;
}

function notes(result) {
  if (!result.warnings.length) return null;
  const d = el('details', 'bs-notes'),
    n = result.warnings.length;
  d.append(el('summary', null, `${n} thing${n > 1 ? 's' : ''} not shown as written`));
  for (const w of result.warnings) d.append(el('div', null, w));
  return d;
}

function count(result) {
  const n = result.shown;
  return el('div', 'bs-count', result.total > n ? `${n} of ${result.total} notes` : `${n} note${n === 1 ? '' : 's'}`);
}

/**
 * Show a base in `host`. `source` is the base text for a block in a note; a .base page leaves it out and the host
 * reads its file.
 * @param {HTMLElement} host
 * @param {string} [source]
 * @param {string} [view] the name of the view to open first
 * @returns {{ id: string, destroy(): void }}
 */
export function mountBase(host, source, view) {
  const id = 'base' + ++seq,
    st = { view: view ?? 0, sort: null },
    folded = new Set();
  const ask = () => vscode.postMessage({ type: 'baseQuery', id, source, view: st.view, sort: st.sort });
  let last = null;
  const api = {
    select(i) {
      st.view = i;
      st.sort = null;
      folded.clear();
      ask();
    },
    sort(colId) {
      const cur = st.sort?.id === colId ? st.sort.dir : null;
      st.sort = cur === null ? { id: colId, dir: 'ASC' } : cur === 'ASC' ? { id: colId, dir: 'DESC' } : null;
      ask();
    },
    fold(label) {
      if (!folded.delete(label)) folded.add(label);
      show(last);
    },
    open: path => vscode.postMessage({ type: 'baseOpen', path }),
    set: (path, key, payload) => vscode.postMessage({ type: 'baseSet', path, key, ...payload }),
  };
  function show(m) {
    last = m;
    host.classList.add('bs-host');
    if (m.error) {
      host.replaceChildren(el('div', 'bs-error', m.tooComplex ? m.error : `This base cannot be read: ${m.error}`));
      return;
    }
    const r = m.result;
    st.view = r.view;
    const body = r.type === 'cards' ? renderCards(r, api, folded) : renderTable(r, api, folded);
    host.replaceChildren(...[switcher(r, api), notes(r), body, count(r)].filter(Boolean));
  }
  mounts.set(id, show);
  host.replaceChildren(el('div', 'bs-count', 'Loading...'));
  ask();
  return {
    id,
    destroy() {
      mounts.delete(id);
      vscode.postMessage({ type: 'baseDrop', id });
    },
  };
}

/**
 * The host's answer to a query: drawn into the mount that asked.
 * @param {{ id: string }} m
 */
export const baseResult = m => mounts.get(m.id)?.(m);
