// @ts-check
// Board edits: send to the host, apply locally (the host does not echo our own edits back), redraw.
// An outside change that arrived while a board edit was open waits in `ui.pending`; the edit is rebased onto it.
import * as K from '../../core/kanban.mjs';
import { ui } from './state.js';
import { root, setText, text, vscode } from '../shared.js';
import { ownEdit } from '../review.js';

// show.js registers the board's own redraw here, so the edit code never imports the views.
let draw = () => {};
/**
 * @param {() => void} fn
 */
export const bindRedraw = fn => {
  draw = fn;
};
export const redraw = () => draw();

const lineCh = (s, off) => {
  const before = s.slice(0, off);
  return { line: before.split('\n').length - 1, ch: off - (before.lastIndexOf('\n') + 1) };
};

function sendOffsets(s, changes, own = true) {
  if (!changes.length) return;
  if (ui.pending != null) {
    const moved = K.rebase(changes, s, ui.pending);
    setText((s = ui.pending));
    ui.pending = null;
    if (!moved) {
      vscode.postMessage({
        type: 'warn',
        text: 'The file changed while you were editing that spot, so this edit was not applied.',
      });
      redraw();
      return;
    }
    changes = moved;
  }
  if (own) ownEdit(s, changes);
  vscode.postMessage({
    type: 'edit',
    changes: changes.map(c => ({ from: lineCh(s, c.from), to: lineCh(s, c.to), insert: c.insert })),
  });
  setText(K.apply(s, changes));
  redraw();
}

/**
 * @param {Change[]} changes
 */
export const edit = changes => sendOffsets(text, changes);

/**
 * An edit that is not the user's own typing (Revert of an outside change): the review baseline stays.
 * @param {Change[]} changes
 */
export const editText = changes => sendOffsets(text, changes, false);

/**
 * A change from outside; while a card, list name or date is being typed it waits, see sendOffsets.
 * @param {string} next
 */
export function updateBoard(next) {
  if (root.querySelector('textarea, .lane-edit') || document.querySelector('.datepick')) {
    ui.pending = next;
    return;
  }
  setText(next);
  redraw();
}
