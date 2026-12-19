// @ts-check
// Keeps a note and its webview in step: edits from the webview go to VS Code as range edits, one after the other;
// changes from elsewhere (undo, git, a sync tool, another editor) go back, and our own edits do not echo.
const vscode = require('vscode');
const { replaceEdit } = require('./workspace.js');

/**
 * @param {import("vscode").TextDocument} doc
 * @param {import("vscode").WebviewPanel} panel
 * @param {(uri: import("vscode").Uri) => void} onOtherDocument a change to a document other than `doc`
 * @returns {{ post: (own?: boolean) => Thenable<boolean>, enqueue: (fn: () => Promise<unknown>) => void,
 *   applyEdits: (changes: LineChange[]) => void, dispose(): void }}
 */
function noteSync(doc, panel, onOtherDocument) {
  let pending = 0,
    queue = Promise.resolve(),
    saveTimer;
  // `own`: an undo or redo of edits made in Gemd, which the review of outside changes leaves out.
  const post = (own = false) => panel.webview.postMessage({ type: 'update', text: doc.getText(), own });
  const enqueue = fn => {
    // A failed edit must not stop the ones after it; the webview gets the real text back.
    queue = queue.then(fn).catch(err => {
      console.error('Gemd: edit', err);
      post(true);
    });
  };
  const sub = vscode.workspace.onDidChangeTextDocument(e => {
    if (e.document === doc && pending === 0 && e.contentChanges.length) post(e.reason !== undefined);
    else if (e.document !== doc && e.contentChanges.length) onOtherDocument(e.document.uri);
  });
  // Save like Obsidian: a clean document is reloaded by VS Code when the file changes on disk; a dirty one is not.
  const save = () => {
    saveTimer = undefined;
    doc.save();
  };
  const autosave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 300);
  };
  return {
    post,
    enqueue,
    applyEdits: changes =>
      enqueue(async () => {
        const edit = replaceEdit(doc.uri, changes);
        pending++;
        let ok = false;
        try {
          ok = await vscode.workspace.applyEdit(edit);
        } finally {
          pending--;
        }
        if (!ok)
          post(true); // resync the webview so it never drifts from the file
        else autosave();
      }),
    dispose() {
      sub.dispose();
      if (saveTimer) {
        clearTimeout(saveTimer);
        save();
      }
    },
  };
}

module.exports = { noteSync };
