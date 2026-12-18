// @ts-check
// The live preview: marks and hides Markdown syntax in the visible lines, except on the lines the cursor is on.
import { reading } from './reading.js';
import { hasHidden } from '../../core/hidden.mjs';
import { Decoration, ViewPlugin } from '@codemirror/view';
import { frontMatterEnd } from './syntax.js';
import { foldedRanges, syntaxTree } from '@codemirror/language';
import { nodeDecorations } from './markdownNodes.js';
import { obsidianLine } from './obsidianSyntax.js';
import { foldChanged } from './folding.js';

function buildDecorations(v) {
  const { state } = v,
    doc = state.doc;
  const active = new Set();
  if (!reading(state))
    for (const r of state.selection.ranges)
      for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) active.add(n);
  const isActive = (from, to) => {
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) if (active.has(n)) return true;
    return false;
  };
  const out = [];
  // Markup that holds a hidden character stays visible, so its red mark shows (a mark inside a hidden range would be
  // covered).
  const add = (from, to, deco) => {
    if (!(deco.point && to > from && hasHidden(doc.sliceString(from, to)))) out.push(deco.range(from, to));
  };
  const line = (pos, cls) => add(doc.lineAt(pos).from, doc.lineAt(pos).from, Decoration.line({ class: cls }));
  const codeLines = new Set();
  const fm = frontMatterEnd(doc);
  const folded = new Set();
  foldedRanges(state).between(0, doc.length, from => {
    folded.add(doc.lineAt(from).number);
  });
  for (let n = 1; fm && n <= doc.lineAt(fm).number; n++) line(doc.line(n).from, 'cm-fm');

  const ctx = { state, doc, fm, active, isActive, add, line, folded, codeLines };
  for (const { from, to } of v.visibleRanges) {
    syntaxTree(state).iterate({ from, to, enter: node => nodeDecorations(ctx, node) });
    // Obsidian syntax the Markdown parser does not know: wikilinks, embeds, tags.
    for (let n = doc.lineAt(from).number; n <= doc.lineAt(to).number; n++) obsidianLine(ctx, n);
  }
  return Decoration.set(out, true);
}

export const livePreview = ViewPlugin.fromClass(
  class {
    constructor(v) {
      this.decorations = buildDecorations(v);
    }
    update(u) {
      if (
        u.docChanged ||
        u.viewportChanged ||
        u.selectionSet ||
        u.transactions.some(t => t.reconfigured) ||
        u.transactions.some(foldChanged) ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      )
        this.decorations = buildDecorations(u.view);
    }
  },
  { decorations: p => p.decorations },
);
