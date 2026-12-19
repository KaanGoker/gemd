// @ts-check
// Block widgets (tables, `$$` math, note embeds) come from state, not from a view plugin.
import { reading } from './reading.js';
import { syntaxTree } from '@codemirror/language';
import { CODE, IMG, frontMatterEnd } from './syntax.js';
import { Decoration, EditorView } from '@codemirror/view';
import { Table } from './table.js';
import { NoteEmbed } from './noteEmbed.js';
import { MathWidget } from './math.js';
import { BaseBlock, baseSource } from './baseEmbed.js';
import { StateField } from '@codemirror/state';

// Block widgets (tables, `$$` math, note embeds) must come from state, not from a view plugin.
function blocks(state) {
  const doc = state.doc,
    sel = state.selection.ranges,
    out = [],
    code = [];
  const outside = (from, to) => reading(state) || !sel.some(r => r.to >= from && r.from <= to);
  syntaxTree(state).iterate({
    enter: n => {
      if (n.name === 'FencedCode') {
        const src = baseSource(doc, n.from, n.to),
          from = doc.lineAt(n.from).from,
          to = doc.lineAt(n.to).to;
        if (src !== null && outside(from, to))
          out.push(Decoration.replace({ widget: new BaseBlock(src, from), block: true }).range(from, to));
      }
      if (CODE.has(n.name)) {
        code.push([n.from, n.to]);
        return false;
      }
      if (n.name !== 'Table') return;
      const from = doc.lineAt(n.from).from,
        to = doc.lineAt(n.to).to;
      if (outside(from, to))
        out.push(
          Decoration.replace({ widget: new Table(doc.sliceString(from, to), from), block: true }).range(from, to),
        );
      return false;
    },
  });
  let c = 0; // code blocks and lines both come in order
  const inCode = pos => {
    while (c < code.length && code[c][1] < pos) c++;
    return c < code.length && code[c][0] <= pos;
  };
  const fm = frontMatterEnd(doc);
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n);
    const em = /^\s*!\[\[([^\]|]+)(?:\|[^\]]*)?\]\]\s*$/.exec(l.text);
    if (em && l.from > fm && !IMG.test(em[1].split('#')[0].trim()) && !inCode(l.from) && outside(l.from, l.to)) {
      out.push(Decoration.replace({ widget: new NoteEmbed(em[1].trim(), l.from), block: true }).range(l.from, l.to));
      continue;
    }
    if (!l.text.trimStart().startsWith('$$') || inCode(l.from)) continue;
    let end = n;
    const one = l.text.trim();
    if (!(one.length > 4 && one.endsWith('$$'))) {
      while (end < doc.lines && !doc.line(end + 1).text.includes('$$')) end++;
      if (end === doc.lines) continue;
      end++;
    }
    const from = l.from,
      to = doc.line(end).to;
    if (outside(from, to)) {
      const src = doc
        .sliceString(from, to)
        .trim()
        .replace(/^\$\$|\$\$$/g, '');
      out.push(Decoration.replace({ widget: new MathWidget(src, true, from), block: true }).range(from, to));
    }
    n = end;
  }
  return Decoration.set(out, true);
}

export const blockField = StateField.define({
  create: blocks,
  update: (v, tr) =>
    tr.docChanged || tr.selection || tr.reconfigured || syntaxTree(tr.startState) !== syntaxTree(tr.state)
      ? blocks(tr.state)
      : v,
  provide: f => EditorView.decorations.from(f),
});
