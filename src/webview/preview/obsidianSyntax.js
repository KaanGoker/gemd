// @ts-check
// Live preview decorations for Obsidian syntax the Markdown parser does not know: wikilinks, embeds, math, highlights,
// tags.
import { IMG, hide } from './syntax.js';
import { Decoration } from '@codemirror/view';
import { Img } from './images.js';
import { INLINE_MATH, MathWidget } from './math.js';
import { TAG } from '../../core/kanban.mjs';

/**
 * @param {any} ctx
 * @param {any} n
 */
export function obsidianLine(ctx, n) {
  const { doc, fm, active, add, codeLines } = ctx;
  if (codeLines.has(n)) return;
  const l = doc.line(n);
  if (l.to <= fm) return;
  const on = active.has(n);
  for (const m of l.text.matchAll(/(!?)\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g)) {
    const s = l.from + m.index,
      e = s + m[0].length,
      target = m[2].trim();
    if (m[1] && IMG.test(target) && !on) {
      add(s, e, Decoration.replace({ widget: new Img(target, /^\d+$/.test(m[3] || '') ? m[3] : '') }));
    } else if (on) {
      add(s, e, Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-target': target } }));
    } else {
      const shown = m[3] !== undefined ? s + m[0].indexOf('|') + 1 : s + m[1].length + 2;
      add(s, shown, hide);
      add(shown, e - 2, Decoration.mark({ class: 'cm-wikilink', attributes: { 'data-target': target } }));
      add(e - 2, e, hide);
    }
  }
  if (!on && !l.text.trimStart().startsWith('$$'))
    for (const m of l.text.matchAll(INLINE_MATH)) {
      if ((l.text.slice(0, m.index).match(/`/g) || []).length % 2) continue;
      const s = l.from + m.index;
      add(s, s + m[0].length, Decoration.replace({ widget: new MathWidget(m[1], false, s) }));
    }
  // ==highlight==, not inside inline code.
  for (const m of l.text.matchAll(/==([^=\n]+)==/g)) {
    if ((l.text.slice(0, m.index).match(/`/g) || []).length % 2) continue;
    const s = l.from + m.index,
      e = s + m[0].length;
    if (on) add(s, e, Decoration.mark({ class: 'cm-highlight' }));
    else {
      add(s, s + 2, hide);
      add(s + 2, e - 2, Decoration.mark({ class: 'cm-highlight' }));
      add(e - 2, e, hide);
    }
  }
  if (/^#{1,6} /.test(l.text)) return;
  for (const m of l.text.matchAll(TAG)) {
    const s = l.from + m.index + m[1].length;
    add(s, s + m[2].length, Decoration.mark({ class: 'cm-tag' }));
  }
}
