// @ts-check
// Foldable callouts: `> [!note]-` starts closed, `> [!note]+` starts open, both with an arrow on the title line. A
// closed callout hides its body. What the reader folds is only in this view (never in the file, never saved).
import { syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { StateEffect, StateField } from '@codemirror/state';
import { calloutHead, isClosed } from '../../core/callouts.mjs';
import { mayReplace } from '../../core/hiddenGuard.mjs';
import { hiddenWarn } from '../hiddenView.js';

/** @type {import('@codemirror/state').StateEffectType<number>} */
const flip = StateEffect.define();

// Start positions of the callouts the reader flipped, kept in step with edits.
const flipped = StateField.define({
  create: () => /** @type {Set<number>} */ (new Set()),
  update(set, tr) {
    let next = set;
    if (tr.docChanged) next = new Set([...set].map(p => tr.changes.mapPos(p, -1)));
    for (const e of tr.effects)
      if (e.is(flip)) {
        next = new Set(next);
        if (!next.delete(e.value)) next.add(e.value);
      }
    return next;
  },
});

class Chevron extends WidgetType {
  /** @param {number} pos @param {boolean} closed @param {boolean} hasBody @param {boolean} warn */
  constructor(pos, closed, hasBody, warn) {
    super();
    this.warn = warn;
    this.pos = pos;
    this.closed = closed;
    this.hasBody = hasBody;
  }
  eq(o) {
    return o.pos === this.pos && o.closed === this.closed && o.hasBody === this.hasBody && o.warn === this.warn;
  }
  toDOM(view) {
    const b = document.createElement('span');
    b.className = 'cm-callout-fold' + (this.closed ? ' closed' : '');
    b.setAttribute('role', 'button');
    b.setAttribute('aria-expanded', String(!this.closed));
    b.setAttribute('aria-label', this.closed ? 'Open callout' : 'Close callout');
    b.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
    if (this.warn) {
      const w = document.createElement('span');
      w.className = 'cm-callout-warn';
      w.textContent = '!';
      w.title = 'The hidden part of this callout contains hidden characters. Open it to see them.';
      b.append(w);
    }
    b.onmousedown = e => {
      e.preventDefault();
      view.dispatch({ effects: flip.of(this.pos) });
    };
    return b;
  }
  ignoreEvent() {
    return true;
  }
}

/** @param {import('@codemirror/state').EditorState} state */
function build(state) {
  const doc = state.doc,
    flips = state.field(flipped),
    out = [];
  syntaxTree(state).iterate({
    enter: n => {
      if (n.name !== 'Blockquote') return;
      const first = doc.lineAt(n.from),
        head = calloutHead(first.text);
      if (!head || !head.fold) return false;
      const last = doc.lineAt(n.to),
        closed = isClosed(head.fold, flips.has(first.from)),
        hasBody = last.number > first.number;
      const warn = closed && hasBody && !mayReplace(doc.sliceString(first.to, last.to), hiddenWarn());
      const w = new Chevron(first.from, closed, hasBody, warn);
      out.push(Decoration.widget({ widget: w, side: -1 }).range(first.to));
      if (closed) {
        out.push(Decoration.line({ class: 'cm-callout-closed' }).range(first.from));
        if (hasBody) out.push(Decoration.replace({}).range(first.to, last.to));
      }
      return false;
    },
  });
  return Decoration.set(out, true);
}

const folds = StateField.define({
  create: build,
  update: (v, tr) =>
    tr.docChanged ||
    tr.reconfigured ||
    tr.effects.some(e => e.is(flip)) ||
    syntaxTree(tr.startState) !== syntaxTree(tr.state)
      ? build(tr.state)
      : v,
  provide: f => EditorView.decorations.from(f),
});

export const calloutFold = [flipped, folds];
