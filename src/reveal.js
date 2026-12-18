// Scroll a note or a board to a line: the line in the editor, the card that starts on it in a board.
import { EditorView } from '@codemirror/view';
import { text } from './shared.js';

export function revealLine(view, line) {
  if (view) {
    const n = Math.min(Math.max(line + 1, 1), view.state.doc.lines), pos = view.state.doc.line(n).from;
    view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    view.focus();
    return;
  }
  let at = 0;
  for (let i = 0; i < line; i++) { at = text.indexOf('\n', at); if (at < 0) return; at++; }
  const card = document.querySelector(`.card[data-start="${at}"]`);
  if (!card) return;
  card.scrollIntoView({ block: 'center', inline: 'center' });
  card.classList.remove('found');
  void card.offsetWidth;
  card.classList.add('found');
  setTimeout(() => card.classList.remove('found'), 2600);
}
