// @ts-check
// Mouse and clipboard in the note: link clicks, pasted images.
import { EditorView } from '@codemirror/view';
import { reading } from './reading.js';
import { follow, vscode } from '../shared.js';

// A click opens a link unless the cursor is on its line (then it edits); Ctrl+click always opens.
export const clicks = EditorView.domEventHandlers({
  mousedown(e, v) {
    const el = /** @type {Element} */ (e.target).closest('[data-target],[data-href]');
    if (!el) return false;
    const line = v.state.doc.lineAt(v.posAtDOM(el)).number;
    const raw = !reading(v.state) && v.state.selection.ranges.some(r => v.state.doc.lineAt(r.head).number === line);
    if (raw && !(e.ctrlKey || e.metaKey)) return false;
    e.preventDefault();
    follow(el);
    return true;
  },
  // A pasted image goes to the host, which saves it like Obsidian and answers with its name (see `pasted`).
  paste(e, v) {
    const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/'));
    if (!f || reading(v.state)) return false;
    e.preventDefault();
    const ext = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' }[f.type] || f.type.slice(6);
    const r = new FileReader();
    r.onload = () => vscode.postMessage({ type: 'paste', ext, data: String(r.result).split(',')[1] });
    r.readAsDataURL(f);
    return true;
  },
});

/**
 * @param {import("@codemirror/view").EditorView} view
 * @param {string} name
 * @param {string} link
 */
export function pasted(view, name, link) {
  if (view) view.dispatch(view.state.replaceSelection(link || `![[${name}]]`));
}
