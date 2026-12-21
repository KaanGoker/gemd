// @ts-check
// Live preview decorations for what the Markdown parser knows: headings, emphasis, code, links, lists, quotes, rules.
import { foldable } from '@codemirror/language';
import { Decoration } from '@codemirror/view';
import { FoldArrow } from './folding.js';
import { CODE, hide } from './syntax.js';
import { Img } from './images.js';
import { Check, TextWidget } from './widgets.js';
import { calloutHead, isCalloutMark } from '../../core/callouts.mjs';

/**
 * @param {DecorationContext} ctx
 * @param {import("@lezer/common").SyntaxNodeRef} node
 * @returns {boolean}
 */
export function nodeDecorations(ctx, node) {
  const { state, doc, fm, active, isActive, add, line, folded, codeLines } = ctx;
  if (node.to <= fm) return false;
  const name = node.name,
    on = isActive(node.from, node.to);
  const h = /^ATXHeading(\d)$/.exec(name);
  if (h) {
    const l = doc.lineAt(node.from);
    line(l.from, 'cm-h cm-h' + h[1]);
    if (folded.has(l.number) || foldable(state, l.from, l.to))
      add(l.from, l.from, Decoration.widget({ widget: new FoldArrow(l.from, folded.has(l.number)), side: -1 }));
    return;
  }
  if (CODE.has(name)) {
    for (let n = doc.lineAt(node.from).number; n <= doc.lineAt(node.to).number; n++) {
      codeLines.add(n);
      if (name === 'FencedCode') line(doc.line(n).from, 'cm-codeblock');
    }
    return false;
  }
  switch (name) {
    case 'HeaderMark':
      if (!on && node.node.parent.name.startsWith('ATX'))
        add(node.from, Math.min(node.to + 1, doc.lineAt(node.from).to), hide);
      return;
    case 'StrongEmphasis':
      add(node.from, node.to, Decoration.mark({ class: 'cm-strong' }));
      return;
    case 'Emphasis':
      add(node.from, node.to, Decoration.mark({ class: 'cm-em' }));
      return;
    case 'Strikethrough':
      add(node.from, node.to, Decoration.mark({ class: 'cm-strike' }));
      return;
    case 'InlineCode':
      add(node.from, node.to, Decoration.mark({ class: 'cm-code' }));
      return;
    case 'EmphasisMark':
    case 'StrikethroughMark':
      if (!on) add(node.from, node.to, hide);
      return;
    case 'CodeMark':
      if (!on && node.node.parent.name === 'InlineCode') add(node.from, node.to, hide);
      return;
    case 'Image': {
      const url = node.node.getChild('URL');
      if (on || !url) return false;
      const alt = doc.sliceString(node.from + 2, node.to).split('](')[0];
      const w = /\|(\d+)$/.exec(alt);
      add(
        node.from,
        node.to,
        Decoration.replace({
          widget: new Img(doc.sliceString(url.from, url.to).replace(/^<|>$/g, ''), w ? w[1] : ''),
        }),
      );
      return false;
    }
    case 'Link': {
      const url = node.node.getChild('URL');
      // The parser reads the `[!note]` of a callout as a link; drawn as one, it would wipe out the callout's title.
      if (!url && isCalloutMark(doc.lineAt(node.from), node.from)) return false;
      const href = url ? doc.sliceString(url.from, url.to) : '';
      add(node.from, node.to, Decoration.mark({ class: 'cm-link', attributes: { 'data-href': href } }));
      if (!on) {
        for (const m of node.node.getChildren('LinkMark')) add(m.from, m.to, hide);
        if (url) add(url.from, url.to, hide);
      }
      return false;
    }
    case 'ListMark': {
      const task = node.node.parent.getChild('Task');
      // Obsidian: "- " turns into a bullet as soon as the space is typed, also on the line being edited.
      const bullet = !task && /^[-*+] $/.test(doc.sliceString(node.from, node.to + 1));
      // Nested lists: the leading spaces get wider and the mark changes per level (filled, hollow, square).
      let depth = 0;
      for (let p = node.node.parent; p; p = p.parent) if (p.name === 'BulletList' || p.name === 'OrderedList') depth++;
      const l = doc.lineAt(node.from);
      if (node.from > l.from && /^\s+$/.test(doc.sliceString(l.from, node.from)))
        add(l.from, node.from, Decoration.mark({ class: 'cm-indent' }));
      if (bullet)
        add(
          node.from,
          node.to,
          Decoration.replace({ widget: new TextWidget('', 'cm-bullet cm-b' + ((depth - 1) % 3)) }),
        );
      else if (task && !on) add(node.from, Math.min(node.to + 1, task.from), hide);
      return;
    }
    case 'TaskMarker': {
      const checked = doc.sliceString(node.from + 1, node.from + 2) !== ' ';
      if (checked && node.to + 1 < doc.lineAt(node.to).to)
        add(node.to + 1, doc.lineAt(node.to).to, Decoration.mark({ class: 'cm-done' }));
      if (!on) add(node.from, node.to, Decoration.replace({ widget: new Check(checked, node.from + 1) }));
      return;
    }
    case 'Blockquote': {
      const first = doc.lineAt(node.from),
        last = doc.lineAt(node.to);
      const c = calloutHead(first.text);
      for (let n = first.number; n <= last.number; n++) {
        const l = doc.line(n);
        if (!l.text.startsWith('>')) continue;
        line(
          l.from,
          c
            ? `cm-callout cm-callout-${c.type.toLowerCase()}${n === first.number ? ' cm-callout-first' : ''}`
            : 'cm-quote',
        );
        if (!active.has(n)) add(l.from, l.from + (l.text.startsWith('> ') ? 2 : 1), hide);
      }
      if (c && !on) {
        const s = first.from + first.text.indexOf('[!'),
          e = first.from + first.text.indexOf(']', s - first.from) + 1;
        const label = c.type[0].toUpperCase() + c.type.slice(1);
        add(
          s,
          Math.min(e + c.marker + (c.title ? 1 : 0), first.to),
          Decoration.replace({ widget: new TextWidget(c.title ? '' : label, 'cm-callout-title') }),
        );
        if (c.title) add(e + c.marker + 1, first.to, Decoration.mark({ class: 'cm-callout-title' }));
      }
      return;
    }
    case 'QuoteMark':
      return;
    case 'HorizontalRule':
      if (!on) {
        line(node.from, 'cm-hr');
        add(node.from, node.to, hide);
      }
      return;
  }
}
