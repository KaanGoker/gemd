// @ts-check
// The note text goes to the host as line/character edits; an outside change comes back as a minimal range.
import { Annotation } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { setText, vscode } from '../shared.js';
import { diffRange } from '../../core/kanban.mjs';
import { Outside } from '../review.js';

export const Remote = Annotation.define();

export const toHost = EditorView.updateListener.of(u => {
  if (!u.docChanged || u.transactions.some(t => t.annotation(Remote))) return;
  const changes = [];
  u.changes.iterChanges((fromA, toA, _fb, _tb, ins) => {
    const a = u.startState.doc.lineAt(fromA),
      b = u.startState.doc.lineAt(toA);
    changes.push({
      from: { line: a.number - 1, ch: fromA - a.from },
      to: { line: b.number - 1, ch: toA - b.from },
      insert: ins.toString(),
    });
  });
  setText(u.state.doc.toString());
  vscode.postMessage({ type: 'edit', changes });
});

/**
 * A change from outside: replace only the differing middle so the cursor stays where it was.
 * `own`: VS Code's undo or redo of an edit made here, which does not count as a change from outside.
 * @param {import("@codemirror/view").EditorView} view
 * @param {string} next
 * @param {boolean} [own=false]
 */
export function updateEditor(view, next, own = false) {
  const change = diffRange(view.state.doc.toString(), next);
  setText(next);
  view.dispatch({ changes: change, annotations: [Remote.of(true), Outside.of(!own)] });
}
