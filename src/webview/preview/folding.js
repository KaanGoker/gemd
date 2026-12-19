// @ts-check
// Heading folds: the arrow widget, and the folded lines sent to the host so they come back when the note opens.
import { EditorView, WidgetType } from '@codemirror/view';
import { ensureSyntaxTree, foldEffect, foldable, foldedRanges, unfoldEffect } from '@codemirror/language';
import { outlineChanged } from '../outline.js';
import { vscode } from '../shared.js';

// The arrow left of a heading, like Obsidian: shown on hover, always shown while the section is folded.
export class FoldArrow extends WidgetType {
  constructor(pos, folded) {
    super();
    this.pos = pos;
    this.folded = folded;
  }
  eq(o) {
    return o.pos === this.pos && o.folded === this.folded;
  }
  toDOM(v) {
    const s = document.createElement('span');
    s.className = 'cm-fold-arrow' + (this.folded ? ' folded' : '');
    s.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    s.onmousedown = e => {
      e.preventDefault();
      toggleFold(v, v.state.doc.lineAt(this.pos));
    };
    return s;
  }
  ignoreEvent() {
    return true;
  }
}

function toggleFold(v, line) {
  const effects = [];
  foldedRanges(v.state).between(line.to, line.to, (from, to) => {
    if (from === line.to) effects.push(unfoldEffect.of({ from, to }));
  });
  if (!effects.length) {
    const r = foldable(v.state, line.from, line.to);
    if (r) effects.push(foldEffect.of(r));
  }
  if (effects.length) v.dispatch({ effects });
}

/**
 * @param {import("@codemirror/state").Transaction} tr
 * @returns {boolean}
 */
export const foldChanged = tr => tr.effects.some(e => e.is(foldEffect) || e.is(unfoldEffect));

// Folded headings go to the host by line number, so they come back when the note opens again.
let foldTimer,
  lastFolds = '';

export const foldsToHost = EditorView.updateListener.of(u => {
  if (u.docChanged) outlineChanged();
  if (foldedRanges(u.startState) === foldedRanges(u.state)) return;
  clearTimeout(foldTimer);
  foldTimer = setTimeout(() => {
    const lines = [];
    foldedRanges(u.view.state).between(0, u.view.state.doc.length, from => {
      lines.push(u.view.state.doc.lineAt(from).number);
    });
    const json = JSON.stringify(lines);
    if (json !== lastFolds) {
      lastFolds = json;
      vscode.postMessage({ type: 'folds', lines });
    }
  }, 300);
});

/**
 * Folds saved last time, only where that line still starts a foldable heading.
 * @param {import("@codemirror/view").EditorView} view
 * @param {number[]} folds line numbers
 */
export function restoreFolds(view, folds) {
  ensureSyntaxTree(view.state, view.state.doc.length, 500);
  const effects = [];
  for (const n of folds) {
    if (n > view.state.doc.lines) continue;
    const l = view.state.doc.line(n),
      r = /^#{1,6}\s/.test(l.text) && foldable(view.state, l.from, l.to);
    if (r) effects.push(foldEffect.of(r));
  }
  lastFolds = JSON.stringify(folds);
  if (effects.length) view.dispatch({ effects });
}
