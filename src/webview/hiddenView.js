// @ts-check
// Hidden characters shown as red chips in the editor, reading view, tables and board cards; the text itself never
// changes.
import { StateField, Compartment, Prec } from '@codemirror/state';
import { EditorView, Decoration, WidgetType } from '@codemirror/view';
import { scanHidden, wrapHidden, hiddenMessage } from '../core/hidden.mjs';

let enabled = true;
const toggle = new Compartment();

const label = f =>
  f.text !== undefined
    ? 'hidden: ' + (f.text.length > 60 ? f.text.slice(0, 60) + '...' : f.text)
    : /^\d/.test(f.name)
      ? f.code + ' +' + (parseInt(f.name, 10) - 1)
      : f.code;
const title = f => hiddenMessage(f) + '. Invisible in most editors, but an AI agent reading this note sees it.';

class Chip extends WidgetType {
  constructor(f) {
    super();
    this.f = f;
  }
  eq(o) {
    return o.f.code === this.f.code && o.f.name === this.f.name && o.f.text === this.f.text;
  }
  toDOM() {
    const s = document.createElement('span');
    s.className = 'cm-hidden';
    s.textContent = label(this.f);
    s.title = title(this.f);
    return s;
  }
  ignoreEvent() {
    return false;
  }
}

const marks = doc =>
  Decoration.set(
    scanHidden(doc.toString()).map(f => Decoration.replace({ widget: new Chip(f) }).range(f.from, f.from + f.len)),
  );

const field = StateField.define({
  create: s => marks(s.doc),
  update: (v, tr) => (tr.docChanged ? marks(tr.state.doc) : v),
  // Highest precedence so a chip shows even where live preview hides Markdown syntax around it.
  provide: f => [Prec.highest(EditorView.decorations.from(f)), EditorView.atomicRanges.of(v => v.state.field(f))],
});

// Is the hidden text warning on? Widgets that replace source text show the source when it is, and the text holds
// some.
export const hiddenWarn = () => enabled;

/**
 * @returns {import("@codemirror/state").Extension}
 */
export const hiddenMarks = () => toggle.of(enabled ? field : []);

/**
 * @param {import("@codemirror/view").EditorView} view
 * @param {boolean} on
 */
export function setHiddenMarks(view, on) {
  enabled = on;
  if (view) view.dispatch({ effects: toggle.reconfigure(on ? field : []) });
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * For HTML built by `inline()`.
 * @param {string} html
 * @returns {string}
 */
export const markHidden = html =>
  enabled ? wrapHidden(html, f => `<span class="cm-hidden" title="${esc(title(f))}">${esc(label(f))}</span>`) : html;
