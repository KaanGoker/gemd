// @ts-check
// Boards embedded in a note (`![[Board]]`): link name to board file. Their edits go to that file, never to the note.
const vscode = require('vscode');
const { readText, replaceEdit } = require('./workspace.js');

/**
 * @param {import("vscode").WebviewPanel} panel
 * @param {(fn: () => Promise<unknown>) => void} enqueue
 * @returns {{ text(uri: import("vscode").Uri): Promise<string>, add(name: string, uri: import("vscode").Uri): void,
 *   changed(uri: import("vscode").Uri): void, edit(m: Extract<ToHost, { type: 'boardEdit' }>): void, flush(): void }}
 */
function embeddedBoards(panel, enqueue) {
  const boards = new Map(),
    saves = new Map();
  let pending = 0;
  const text = async u =>
    vscode.workspace.textDocuments.find(d => d.uri.toString() === u.toString())?.getText() ?? (await readText(u));
  const send = async (u, except) => {
    let body;
    try {
      body = await text(u);
    } catch {
      return;
    }
    for (const [name, bu] of boards)
      if (name !== except && bu.toString() === u.toString())
        panel.webview.postMessage({ type: 'embedded', name, text: body, board: true });
  };
  return {
    text,
    add: (name, uri) => boards.set(name, uri),
    // The board file changed elsewhere: redraw it here, unless one of our own edits is being applied.
    changed: uri => {
      if (pending === 0 && [...boards.values()].some(b => b.toString() === uri.toString())) send(uri);
    },
    // An edit made in an embedded board: line/character edits on the board file, then saved like a note.
    edit(m) {
      const u = boards.get(String(m.name));
      if (!u) return;
      enqueue(async () => {
        const edit = replaceEdit(u, m.changes);
        pending++;
        let ok = false,
          d;
        try {
          d = await vscode.workspace.openTextDocument(u);
          ok = await vscode.workspace.applyEdit(edit);
        } finally {
          pending--;
        }
        if (!ok || !d) return send(u);
        send(u, String(m.name)); // the same board under another link name
        const k = u.toString();
        clearTimeout(saves.get(k)?.timer);
        saves.set(k, {
          d,
          timer: setTimeout(() => {
            saves.delete(k);
            d.save();
          }, 300),
        });
      });
    },
    // The note closed: boards with a save waiting are saved now.
    flush() {
      for (const b of saves.values()) {
        clearTimeout(b.timer);
        b.d.save();
      }
    },
  };
}

module.exports = { embeddedBoards };
