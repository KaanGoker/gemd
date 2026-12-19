// @ts-check
// ```mermaid blocks drawn as diagrams in live preview and reading view. A broken diagram shows its source and the
// error. The cursor inside a block (or "Edit block") shows the text; so does hidden text in it.
import { syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { StateField } from '@codemirror/state';
import { fenceBody } from '../../core/fence.mjs';
import { mayReplace } from '../../core/hiddenGuard.mjs';
import { hiddenWarn } from '../hiddenView.js';
import { renderDiagram } from '../mermaid/load.js';
import { reading } from './reading.js';

class Diagram extends WidgetType {
  /** @param {string} source @param {number} from */
  constructor(source, from) {
    super();
    this.source = source;
    this.from = from;
  }
  eq(o) {
    return o.source === this.source && o.from === this.from;
  }
  toDOM(view) {
    const box = document.createElement('div');
    box.className = 'cm-note-embed cm-mermaid';
    const edit = document.createElement('button');
    edit.className = 'bs-edit-block';
    edit.textContent = 'Edit block';
    edit.onmousedown = e => {
      e.preventDefault();
      view.dispatch({ selection: { anchor: this.from } });
      view.focus();
    };
    const body = document.createElement('div');
    body.className = 'mm-body';
    body.textContent = 'Drawing...';
    box.append(edit, body);
    renderDiagram(this.source).then(
      svg => {
        body.innerHTML = svg;
        body.classList.add('mm-ok');
      },
      err => {
        const msg = document.createElement('div');
        msg.className = 'mm-error';
        msg.textContent = `This diagram cannot be drawn: ${String(err?.message || err).split('\n')[0].slice(0, 300)}`;
        const pre = document.createElement('pre');
        pre.className = 'mm-source';
        pre.textContent = this.source;
        body.replaceChildren(msg, pre);
      },
    );
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

/** @param {import('@codemirror/state').EditorState} state */
function build(state) {
  const doc = state.doc,
    out = [];
  const outside = (/** @type {number} */ a, /** @type {number} */ b) =>
    reading(state) || !state.selection.ranges.some(r => r.to >= a && r.from <= b);
  syntaxTree(state).iterate({
    enter: n => {
      if (n.name !== 'FencedCode') return;
      const first = doc.lineAt(n.from),
        last = doc.lineAt(n.to);
      if (!/^\s*(`{3,}|~{3,})\s*mermaid\s*$/i.test(first.text)) return false;
      const lines = [];
      for (let i = first.number; i <= Math.min(last.number, first.number + 2000); i++) lines.push(doc.line(i).text);
      const body = fenceBody(lines, 'mermaid');
      const safe = mayReplace(doc.sliceString(first.from, last.to), hiddenWarn());
      if (body !== null && safe && outside(first.from, last.to))
        out.push(Decoration.replace({ widget: new Diagram(body, first.from), block: true }).range(first.from, last.to));
      return false;
    },
  });
  return Decoration.set(out, true);
}

export const mermaidField = StateField.define({
  create: build,
  update: (v, tr) =>
    tr.docChanged || tr.selection || tr.reconfigured || syntaxTree(tr.startState) !== syntaxTree(tr.state)
      ? build(tr.state)
      : v,
  provide: f => EditorView.decorations.from(f),
});
