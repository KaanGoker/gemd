// @ts-check
// KaTeX math: inline `$...$` and block `$$...$$` widgets, and inline Markdown with math for table cells.
import katex from 'katex';
import { WidgetType } from '@codemirror/view';
import { esc, inline } from '../shared.js';

// Math as KaTeX HTML. Notes are untrusted: no commands that make links, HTML attributes or images (`trust`), sizes
// and macro expansion bounded; what is too long or nested too deeply shows as its source.
const MAX = 20000,
  SAFE = { throwOnError: false, trust: false, maxSize: 100, maxExpand: 1000 };
function render(src, displayMode) {
  try {
    if (src.length <= MAX)
      return katex.renderToString(src, { displayMode, ...SAFE });
  } catch {
    /* too deep */
  }
  return `<code>${esc(src)}</code>`;
}

// KaTeX math: `$...$` inline (not `$5 and $10`: no space inside the dollars, no digit after the closing one), `$$...$$`
// as a block.
export class MathWidget extends WidgetType {
  constructor(src, display, from) {
    super();
    this.src = src;
    this.display = display;
    this.from = from;
  }
  eq(o) {
    return o.src === this.src && o.display === this.display;
  }
  toDOM(v) {
    const box = document.createElement(this.display ? 'div' : 'span');
    box.className = this.display ? 'cm-math-block' : 'cm-math';
    box.innerHTML = render(this.src, this.display);
    box.onmousedown = e => {
      e.preventDefault();
      v.dispatch({ selection: { anchor: this.from } });
      v.focus();
    };
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

export const INLINE_MATH = /(?<![\\$\w])\$(?=[^\s$])([^$`\n]*?[^\s\\$`])\$(?![\w$])/g;

/**
 * Inline Markdown with `$math$` rendered by KaTeX (table cells).
 * @param {string} s
 * @returns {string}
 */
export function withMath(s) {
  let out = '',
    last = 0;
  for (const m of s.matchAll(INLINE_MATH)) {
    out += inline(s.slice(last, m.index)) + render(m[1], false);
    last = m.index + m[0].length;
  }
  return out + inline(s.slice(last));
}
