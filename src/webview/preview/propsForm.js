// @ts-check
// The properties of a note drawn as a compact form at its top (live preview and reading view). Each edit is one small
// change to the note's front matter through src/core/propsEdit.mjs. "Source" shows the YAML instead; YAML the form
// cannot show is left as source, with a note saying why.
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { EditorState, StateEffect, StateField, Transaction } from '@codemirror/state';
import { readForm, initialValue, notShown, MAX_LINES } from '../../core/propsForm.mjs';
import { HIDDEN_WHY, mayReplace } from '../../core/hiddenGuard.mjs';
import { hiddenWarn } from '../hiddenView.js';
import { addProperty, removeProperty, setList, setValue } from '../../core/propsEdit.mjs';
import { today, vscode } from '../shared.js';
import { el } from '../board/dom.js';
import { reading } from './reading.js';
import { Remote } from './hostSync.js';
import { addRow, propRow } from './propsRows.js';

/** @type {import('@codemirror/state').StateEffectType<boolean>} */
const setSource = StateEffect.define();
const sourceField = StateField.define({
  create: () => false,
  update: (v, tr) => tr.effects.reduce((on, e) => (e.is(setSource) ? !!e.value : on), v),
});

/**
 * The text of the front matter (lines 1 to its closing line) and where it ends, or null when the note has none.
 * @param {import('@codemirror/state').Text} doc
 * @returns {{ text: string, to: number } | null}
 */
function frontText(doc) {
  if (doc.lines < 2 || doc.line(1).text.trimEnd() !== '---') return null;
  for (let n = 2; n <= Math.min(doc.lines, MAX_LINES + 2); n++)
    if (/^(---|\.\.\.)\s*$/.test(doc.line(n).text)) return { text: doc.sliceString(0, doc.line(n).to) + '\n', to: doc.line(n).to };
  return null;
}

/**
 * Apply the change `make` works out for the note text, if any.
 * @param {EditorView} view
 * @param {(text: string) => Change | null | undefined} make
 */
function edit(view, make) {
  try {
    const change = make(view.state.doc.toString());
    if (change) view.dispatch({ changes: change, annotations: Transaction.userEvent.of('props.edit') });
  } catch (e) {
    vscode.postMessage({ type: 'warn', text: `Gemd: ${/** @type {Error} */ (e).message}` });
  }
}

class PropsWidget extends WidgetType {
  /** @param {string} json @param {boolean} readOnly @param {number} left lines of YAML the form leaves out */
  constructor(json, readOnly, left) {
    super();
    this.left = left;
    this.json = json;
    this.readOnly = readOnly;
  }
  eq(o) {
    return o.json === this.json && o.readOnly === this.readOnly && o.left === this.left;
  }
  toDOM(view) {
    const box = el('div', 'cm-props');
    this.fill(box, view);
    return box;
  }
  updateDOM(dom, view) {
    const was = dom.querySelector(':focus')?.getAttribute('data-pfocus');
    this.fill(dom, view);
    if (was) /** @type {HTMLElement | null} */ (dom.querySelector(`[data-pfocus="${CSS.escape(was)}"]`))?.focus();
    return true;
  }
  /** @param {HTMLElement} box @param {EditorView} view */
  fill(box, view) {
    const rows = JSON.parse(this.json),
      ro = this.readOnly;
    const api = {
      readOnly: ro,
      set: (k, v) => edit(view, t => setValue(t, k, v)),
      list: (k, items) => edit(view, t => setList(t, k, items)),
      remove: k => edit(view, t => removeProperty(t, k)),
    };
    const head = el('div', 'pf-head');
    head.append(el('span', 'pf-title', 'Properties'));
    if (!ro) {
      const src = el('button', 'pf-source', 'source');
      src.title = 'Show the YAML';
      src.onclick = () => view.dispatch({ effects: setSource.of(true) });
      head.append(src);
    }
    box.replaceChildren(head, ...rows.map(r => propRow(r, api)));
    if (this.left) {
      const n = el('div', 'pf-left', `${this.left} line${this.left > 1 ? 's' : ''} not shown`);
      if (!ro) {
        const b = el('button', 'pf-source', 'view source');
        b.onclick = () => view.dispatch({ effects: setSource.of(true) });
        n.append(' ', b);
      }
      box.append(n);
    }
    if (!ro)
      box.append(
        addRow((key, type) => {
          if (!key) return 'Type a name';
          let err;
          edit(view, t => {
            try {
              const kind = /** @type {import('../../core/propsForm.mjs').PropType} */ (type);
              return addProperty(t, key, initialValue(kind, today()));
            } catch (e) {
              err = /** @type {Error} */ (e).message;
            }
          });
          return err;
        }),
      );
  }
  ignoreEvent() {
    return true;
  }
}

// A thin bar above the YAML: back to the form, or why there is no form.
class SourceBar extends WidgetType {
  /** @param {string} why */
  constructor(why) {
    super();
    this.why = why;
  }
  eq(o) {
    return o.why === this.why;
  }
  toDOM(view) {
    const bar = el('div', 'cm-props-bar');
    if (this.why) bar.append(el('span', 'pf-why', `Shown as source: ${this.why}.`));
    else {
      bar.append(el('span', 'pf-title', 'Properties (source)'));
      const b = el('button', 'pf-source', 'form');
      b.onclick = () => view.dispatch({ effects: setSource.of(false) });
      bar.append(b);
    }
    return bar;
  }
  ignoreEvent() {
    return true;
  }
}

/** @param {EditorState} state */
function build(state) {
  const none = { deco: Decoration.none, to: -1 },
    ft = frontText(state.doc),
    on = state.field(sourceField);
  const bar = why => ({
    deco: Decoration.set([Decoration.widget({ widget: new SourceBar(why), block: true, side: -1 }).range(0)]),
    to: -1,
  });
  if (!ft) return none;
  const form = readForm(ft.text);
  if (!form) return none;
  // Hidden characters anywhere in it (keys, values, comments): the source shows, with the red chips.
  if (!mayReplace(ft.text, hiddenWarn())) return bar(HIDDEN_WHY);
  if (form.invalid) return bar(form.invalid);
  const ro = reading(state);
  if (on && !ro) return bar('');
  const json = JSON.stringify(form.rows.map(({ key, type, value }) => ({ key, type, value })));
  const widget = new PropsWidget(json, ro, notShown(ft.text, form));
  return { deco: Decoration.set([Decoration.replace({ widget, block: true }).range(0, ft.to)]), to: ft.to };
}

const propsField = StateField.define({
  create: build,
  update: (v, tr) =>
    tr.docChanged || tr.reconfigured || tr.startState.field(sourceField) !== tr.state.field(sourceField)
      ? build(tr.state)
      : v,
  provide: f => EditorView.decorations.from(f, v => v.deco),
});

// While the form stands in for the YAML, typing in the editor must not land inside it (the cursor can sit at its edge).
const guard = EditorState.transactionFilter.of(tr => {
  if (!tr.docChanged || tr.annotation(Remote) || tr.isUserEvent('props')) return tr;
  const to = tr.startState.field(propsField).to;
  if (to < 0) return tr;
  let bad = false;
  tr.changes.iterChangedRanges((a, b, c) => {
    // A line break right after the closing line is how a note below it starts; everything else stays out.
    if (a <= to && !(a === to && b === to && tr.newDoc.sliceString(c, c + 1) === '\n')) bad = true;
  });
  return bad ? [] : tr;
});

export const propsForm = [sourceField, propsField, guard];

/**
 * Where the cursor starts: below the form, not inside the YAML it replaces.
 * @param {EditorView} view
 */
export function cursorBelowProps(view) {
  const to = view.state.field(propsField).to;
  if (to >= 0 && view.state.selection.main.head <= to)
    view.dispatch({ selection: { anchor: Math.min(to + 1, view.state.doc.length) } });
}
