// @ts-check
// GitHub tables render as a real table while the cursor is outside; clicking a row puts the cursor on that line.
import { WidgetType } from '@codemirror/view';
import { withMath } from './math.js';
import { follow } from '../shared.js';

// GitHub tables render as a real table while the cursor is outside; clicking a row puts the cursor on that line.
const cells = r => {
  let s = r.replace(/^\s*(>\s?)+/, '').trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
};

export class Table extends WidgetType {
  constructor(src, from) {
    super();
    this.src = src;
    this.from = from;
  }
  eq(o) {
    return o.src === this.src && o.from === this.from;
  }
  toDOM(v) {
    const rows = this.src.split('\n');
    const align = cells(rows[1] || '').map(c => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
    const wrap = document.createElement('div');
    wrap.className = 'cm-table-wrap';
    const table = document.createElement('table');
    const head = table.createTHead(),
      body = table.createTBody();
    rows.forEach((r, i) => {
      if (i === 1 || !r.trim()) return;
      const tr = (i ? body : head).insertRow();
      tr.dataset.line = i;
      cells(r).forEach((c, j) => {
        const td = document.createElement(i ? 'td' : 'th');
        td.innerHTML = withMath(c);
        if (align[j]) td.style.textAlign = align[j];
        tr.append(td);
      });
    });
    wrap.append(table);
    wrap.onmousedown = e => {
      e.preventDefault();
      const target = /** @type {Element} */ (e.target);
      const a = target.closest('[data-target],[data-href]');
      if (a) return follow(a);
      const n =
        v.state.doc.lineAt(this.from).number +
        Number(/** @type {HTMLElement | null} */ (target.closest('tr'))?.dataset.line || 0);
      v.dispatch({ selection: { anchor: v.state.doc.line(n).to } });
      v.focus();
    };
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}
