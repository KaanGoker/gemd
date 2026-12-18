// @ts-check
// KaTeX math: inline `$...$` and block `$$...$$` widgets, and inline Markdown with math for table cells.
import katex from 'katex';
import { WidgetType } from '@codemirror/view';
import { inline } from '../shared.js';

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
    box.innerHTML = katex.renderToString(this.src, { displayMode: this.display, throwOnError: false });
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

// Inline Markdown with `$math$` rendered by KaTeX (table cells).
/**
 * @param {any} s
 * @returns {string}
 */
export function withMath(s) {
  let out = '',
    last = 0;
  for (const m of s.matchAll(INLINE_MATH)) {
    out += inline(s.slice(last, m.index)) + katex.renderToString(m[1], { throwOnError: false });
    last = m.index + m[0].length;
  }
  return out + inline(s.slice(last));
}
