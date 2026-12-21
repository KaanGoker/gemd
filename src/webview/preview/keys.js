// @ts-check
// Key commands: Ctrl+L task toggle and Obsidian's default formatting hotkeys.
import { EditorSelection } from '@codemirror/state';
import { commentCallout, link, wrap } from '../../core/format.mjs';

/**
 * Ctrl+L like Obsidian: text -> `- [ ] text`, `- text` -> `- [ ] text`, then tick and untick.
 * @param {import("@codemirror/view").EditorView} v
 * @returns {boolean}
 */
export function toggleTask(v) {
  const changes = [],
    seen = new Set();
  for (const r of v.state.selection.ranges)
    for (let n = v.state.doc.lineAt(r.from).number; n <= v.state.doc.lineAt(r.to).number; n++) {
      if (seen.has(n)) continue;
      seen.add(n);
      const l = v.state.doc.line(n),
        m = /^(\s*)([-*+] |\d+[.)] )?(\[[ xX]\](?: |$))?/.exec(l.text);
      const at = l.from + m[1].length + (m[2] || '').length;
      if (m[3]) changes.push({ from: at + 1, to: at + 2, insert: m[3][1] === ' ' ? 'x' : ' ' });
      else changes.push({ from: at, insert: m[2] ? '[ ] ' : '- [ ] ' });
    }
  const set = v.state.changes(changes);
  v.dispatch({ changes: set, selection: v.state.selection.map(set, 1) });
  return true;
}

// Apply a format.mjs edit to every selection range.
const format = fn => v => {
  const doc = v.state.doc.toString();
  v.dispatch(
    v.state.changeByRange(r => {
      const e = fn(doc, r.from, r.to),
        changes = v.state.changes(e.changes);
      return { changes, range: EditorSelection.range(e.from, e.to) };
    }),
  );
  return true;
};

// Obsidian's default formatting hotkeys plus Ctrl+Alt+M for a comment (Ctrl+E is in webview.js); VS Code's own use
// of these keys is turned off in package.json.
export const formatKeys = [
  { key: 'Mod-b', run: format((t, f, to) => wrap(t, f, to, '**')) },
  { key: 'Mod-i', run: format((t, f, to) => wrap(t, f, to, '*')) },
  { key: 'Mod-/', run: format((t, f, to) => wrap(t, f, to, '%%')) },
  { key: 'Mod-k', run: format(link) },
  { key: 'Mod-Alt-m', run: format(commentCallout) }, // Word's and Google Docs' 'new comment' key
];
