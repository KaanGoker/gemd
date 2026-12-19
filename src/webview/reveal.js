// @ts-check
// Scroll a note or a board to a line (the line in the editor, the card that starts on it in a board) or to a heading.
import { EditorView } from '@codemirror/view';
import { findAnchor } from '../core/links.mjs';
import { text, vscode } from './shared.js';
import { reading } from './preview/reading.js';

/**
 * @param {import("@codemirror/view").EditorView} view
 * @param {number} line 0-based
 */
export function revealLine(view, line) {
  if (view) {
    const n = Math.min(Math.max(line + 1, 1), view.state.doc.lines),
      pos = view.state.doc.line(n).from;
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    view.focus();
    return;
  }
  let at = 0;
  for (let i = 0; i < line; i++) {
    at = text.indexOf('\n', at);
    if (at < 0) return;
    at++;
  }
  const card = /** @type {HTMLElement | null} */ (document.querySelector(`.card[data-start="${at}"]`));
  if (!card) return;
  card.scrollIntoView({ block: 'center', inline: 'center' });
  card.classList.remove('found');
  void card.offsetWidth;
  card.classList.add('found');
  setTimeout(() => card.classList.remove('found'), 2600);
}

/**
 * Scroll to `#Heading` or `#^block` from a link.
 * @param {import("@codemirror/view").EditorView} view
 * @param {string} sub a heading, or `^id` for a block
 */
export function revealAnchor(view, sub) {
  if (!view) return;
  const i = findAnchor(view.state.doc.toString(), sub);
  if (i < 0) return vscode.postMessage({ type: 'warn', text: `No "${sub}" in this note` });
  const pos = view.state.doc.line(i + 1).from;
  view.dispatch({
    selection: reading(view.state) ? undefined : { anchor: pos },
    effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 40 }),
  });
  view.focus();
}
