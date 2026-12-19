// @ts-check
// What a webview that shows Bases asks the host for: run a base, open a note, set a property. One instance per
// webview; every query it was asked is run again when the vault changes.
const vscode = require('vscode');
const { openLink } = require('../openLinks.js');
const { runQuery } = require('./query.js');
const { setNoteProperty } = require('./edit.js');
const { plain } = require('../safeText.js');
const { onNotesChanged } = require('./notes.js');

/**
 * @param {{ webview: import("vscode").Webview, uri: import("vscode").Uri, text?: () => string }} options
 *   `text` gives the base's own text (a .base file); a block in a note sends its text with the query.
 * @returns {{ handlers: MessageHandlers, dispose(): void }}
 */
function baseMessages({ webview, uri, text }) {
  const queries = new Map(),
    allowed = new Map(); // query id -> paths of the notes its last result returned
  const answer = async id => {
    const q = queries.get(id);
    if (!q) return;
    let out;
    try {
      out = await runQuery({ source: q.source ?? text?.() ?? '', view: q.view, sort: q.sort, uri, webview });
    } catch (err) {
      out = { error: String(err?.message || err) };
    }
    if (!queries.has(id)) return;
    allowed.set(id, new Set((out.result?.groups || []).flatMap(g => g.rows.map(r => r.path))));
    webview.postMessage({ type: 'baseResult', id, ...out });
  };
  const refresh = () => [...queries.keys()].forEach(answer);
  const sub = onNotesChanged(refresh);
  return {
    handlers: {
      baseQuery(m) {
        queries.set(String(m.id), { source: typeof m.source === 'string' ? m.source : undefined, view: m.view, sort: m.sort });
        return answer(String(m.id));
      },
      baseDrop(m) {
        queries.delete(String(m.id));
        allowed.delete(String(m.id));
      },
      baseOpen: m => openLink(String(m.path), uri),
      async baseSet(m) {
        try {
          const ok = new Set([...allowed.values()].flatMap(s => [...s]));
          await setNoteProperty(
            String(m.path),
            String(m.key),
            'value' in m ? { value: m.value } : { typed: m.typed },
            ok,
          );
        } catch (err) {
          vscode.window.showWarningMessage(plain(`Gemd: ${err.message}`));
        }
        refresh();
      },
    },
    dispose: () => sub.dispose(),
  };
}

module.exports = { baseMessages };
