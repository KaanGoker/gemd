// @ts-check
// Footnotes in live preview and reading view: `[^1]` is a superscript link with a hover preview, a definition line
// `[^1]: text` shows its number and a way back, `^[text]` is an inline note. Click a reference to jump to its
// definition and the number on the definition to jump back. Source stays source on the line being edited, and
// wherever the replaced text holds hidden characters.
import { Decoration, EditorView, ViewPlugin, WidgetType } from '@codemirror/view';
import { defOf, scanFootnotes } from '../../core/footnotes.mjs';
import { mayReplace } from '../../core/hiddenGuard.mjs';
import { hiddenWarn } from '../hiddenView.js';
import { inline } from '../shared.js';
import { reading } from './reading.js';

/**
 * Scroll a position into the middle of the view and flash its line; the cursor and the file stay as they are.
 * @param {EditorView} view
 * @param {number} pos
 */
function jump(view, pos) {
  view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
  requestAnimationFrame(() => {
    const line = view.domAtPos(pos).node;
    const el = (line instanceof Element ? line : line.parentElement)?.closest('.cm-line');
    el?.classList.add('cm-fn-flash');
    setTimeout(() => el?.classList.remove('cm-fn-flash'), 1400);
  });
}

let pop = /** @type {HTMLElement | null} */ (null);
const hidePop = () => {
  pop?.remove();
  pop = null;
};

/**
 * The hover preview: the note's text as small inline Markdown (escaped first), next to the mark.
 * @param {HTMLElement} at
 * @param {string} text
 */
function showPop(at, text) {
  hidePop();
  pop = document.createElement('div');
  pop.className = 'cm-fn-pop';
  pop.innerHTML = text ? inline(text) : '<em>No definition found</em>';
  document.body.append(pop);
  const r = at.getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
  const below = r.bottom + 6 + pop.offsetHeight < window.innerHeight;
  pop.style.top = (below ? r.bottom + 6 : r.top - 6 - pop.offsetHeight) + 'px';
}

class Mark extends WidgetType {
  /** @param {number} n @param {string} text @param {number | null} target @param {string} cls */
  constructor(n, text, target, cls) {
    super();
    this.n = n;
    this.text = text;
    this.target = target;
    this.cls = cls;
  }
  eq(o) {
    return o.n === this.n && o.text === this.text && o.target === this.target && o.cls === this.cls;
  }
  toDOM(view) {
    const s = document.createElement('sup');
    s.className = this.cls;
    s.textContent = String(this.n);
    s.setAttribute('role', this.target == null ? 'note' : 'link');
    s.setAttribute('aria-label', `Footnote ${this.n}`);
    s.onmouseenter = () => showPop(s, this.text);
    s.onmouseleave = hidePop;
    s.onmousedown = e => {
      e.preventDefault();
      hidePop();
      if (this.target != null) jump(view, this.target);
    };
    return s;
  }
  ignoreEvent() {
    return true;
  }
}

// The number at the start of a definition, and the arrow back at its end; both jump to the first reference.
class DefMark extends WidgetType {
  /** @param {string} label @param {number | null} n @param {number | null} back @param {boolean} arrow */
  constructor(label, n, back, arrow) {
    super();
    this.label = label;
    this.n = n;
    this.back = back;
    this.arrow = arrow;
  }
  eq(o) {
    return o.label === this.label && o.n === this.n && o.back === this.back && o.arrow === this.arrow;
  }
  toDOM(view) {
    const s = document.createElement('span');
    s.className = this.arrow ? 'cm-fn-back' : 'cm-fn-num';
    s.textContent = this.arrow ? '\u21a9' : `${this.n ?? this.label}.`;
    s.setAttribute('role', 'link');
    s.setAttribute('aria-label', this.arrow ? 'Back to the text' : `Footnote ${this.n ?? this.label}`);
    s.onmousedown = e => {
      e.preventDefault();
      if (this.back != null) jump(view, this.back);
    };
    return s;
  }
  ignoreEvent() {
    return true;
  }
}

/** @param {EditorView} v */
function build(v) {
  const { state } = v,
    doc = state.doc,
    warn = hiddenWarn(),
    out = [];
  const s = scanFootnotes(doc.toString());
  const live = new Set();
  if (!reading(state))
    for (const r of state.selection.ranges)
      for (let n = doc.lineAt(r.from).number; n <= doc.lineAt(r.to).number; n++) live.add(n);
  const raw = (/** @type {number} */ a, /** @type {number} */ b) => {
    for (let n = doc.lineAt(a).number; n <= doc.lineAt(b).number; n++) if (live.has(n)) return true;
    return false;
  };
  for (const r of s.refs) {
    const src = doc.sliceString(r.from, r.to);
    if (raw(r.from, r.to) || !mayReplace(src, warn)) {
      out.push(Decoration.mark({ class: 'cm-fnref-raw' }).range(r.from, r.to));
      continue;
    }
    const d = defOf(s.defs, r.label);
    const w = new Mark(r.n, d?.text ?? '', d ? d.labelFrom : null, 'cm-fnref');
    out.push(Decoration.replace({ widget: w }).range(r.from, r.to));
  }
  for (const r of s.inlines) {
    if (raw(r.from, r.to) || !mayReplace(doc.sliceString(r.from, r.to), warn)) continue;
    out.push(Decoration.replace({ widget: new Mark(r.n, r.text, null, 'cm-fnref cm-fninline') }).range(r.from, r.to));
  }
  for (const d of s.defs) {
    const first = doc.lineAt(d.from).number,
      last = doc.lineAt(d.to).number;
    for (let n = first; n <= last; n++) out.push(Decoration.line({ class: n === first ? 'cm-fndef' : 'cm-fndef cm-fncont' }).range(doc.line(n).from));
    if (raw(d.from, d.to) || !mayReplace(doc.sliceString(d.labelFrom, d.labelTo), warn)) continue;
    const num = new DefMark(d.label, d.n, d.firstRef, false);
    out.push(Decoration.replace({ widget: num }).range(d.labelFrom, d.labelTo));
    if (d.firstRef != null)
      out.push(Decoration.widget({ widget: new DefMark(d.label, d.n, d.firstRef, true), side: 1 }).range(d.to));
  }
  return Decoration.set(out, true);
}

export const footnotes = ViewPlugin.fromClass(
  class {
    /** @param {EditorView} v */
    constructor(v) {
      this.decorations = build(v);
    }
    /** @param {import('@codemirror/view').ViewUpdate} u */
    update(u) {
      if (u.docChanged || u.selectionSet || u.transactions.some(t => t.reconfigured)) this.decorations = build(u.view);
    }
    destroy() {
      hidePop();
    }
  },
  { decorations: p => p.decorations },
);
