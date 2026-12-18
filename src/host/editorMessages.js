// @ts-check
// What the webview of a note asks the host for: edits, folds, links, embeds, pasted images, image sources.
const path = require('path');
const hidden = require('./hidden.js');
const V = require('../core/vault.mjs');
const vscode = require('vscode');
const { fontSize, initialState, saveFolds, saveOutline, saveSwim, saveTasks } = require('./viewState.js');
const { vaultIndex } = require('./vaultIndex.js');
const { appConfig, decode, rel } = require('./workspace.js');
const { reveals } = require('./panels.js');
const { openLink, resolve } = require('./openLinks.js');
const { createNote } = require('./noteCommands.js');
const { section, splitLink } = require('../core/links.mjs');
const { isKanban } = require('../core/kanban.mjs');
const { pasteImage } = require('./pasteImage.js');

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").TextDocument} doc
 * @param {import("vscode").WebviewPanel} panel
 * @param {any} entry
 * @param {any} sync
 * @param {any} boards
 * @param {any} bases
 * @returns {(m: any) => any}
 */
function editorMessages(ctx, doc, panel, entry, sync, boards, bases) {
  const key = doc.uri.toString();
  const post = m => panel.webview.postMessage(m);
  const handlers = {
    ...bases.handlers,
    ready() {
      post({
        type: 'init',
        text: doc.getText(),
        fontSize: fontSize(),
        title: path.posix.basename(doc.uri.path, '.md'),
        ...initialState(ctx, doc.uri),
        hiddenText: hidden.on(),
      });
      // Every note as `[[` would write it from here under app.json's link format; Markdown links when it asks for them.
      Promise.all([vaultIndex(), appConfig()]).then(([ix, app]) =>
        post({
          type: 'names',
          markdown: !!app.useMarkdownLinks,
          names: [
            ...new Set(
              ix
                .paths()
                .filter(p => /\.md$/i.test(p))
                .map(p => V.linkPath(ix, p, rel(doc.uri) || '', app.newLinkFormat)),
            ),
          ].sort(),
        }),
      );
      entry.ready = true;
      if (reveals.has(key)) {
        post({ type: 'reveal', ...reveals.get(key) });
        reveals.delete(key);
      }
    },
    edit: m => sync.applyEdits(m.changes),
    folds: m => saveFolds(ctx, doc.uri, m.lines),
    tasksState: m => saveTasks(ctx, doc.uri, m.state),
    swimState: m => saveSwim(ctx, doc.uri, m.on),
    boardEdit: m => boards.edit(m),
    outline: m => saveOutline(ctx, m.open),
    open: m => openLink(m.target, doc.uri),
    warn: m => vscode.window.showWarningMessage(String(m.text)),
    copy: m =>
      vscode.env.clipboard.writeText(String(m.text)).then(() => vscode.window.setStatusBarMessage('Link copied', 2000)),
    newNote: m => createNote(vscode.Uri.joinPath(doc.uri, '..'), String(m.name)),
    external(m) {
      const href = String(m.href);
      if (/^(https?|mailto):/i.test(href)) vscode.env.openExternal(vscode.Uri.parse(href));
      else if (!/^[a-z][\w+.-]*:/i.test(href)) openLink(decode(href), doc.uri);
    },
    // `![[Note]]`, `![[Note#Heading]]`: the text to show, or null when the note or the part is missing.
    embed(m) {
      const name = String(m.name),
        [file, sub] = splitLink(name);
      (file ? resolve(file, doc.uri) : Promise.resolve(doc.uri)).then(async u => {
        let body = null,
          board = false;
        // A Kanban file embeds as a live board, whole; the host keeps which file it is for the edits that follow.
        if (u)
          try {
            const raw = await boards.text(u);
            board = !sub && isKanban(raw.replace(/\r\n/g, '\n'));
            if (board) boards.add(name, u);
            body = board ? raw : section(raw, sub);
          } catch {
            /* unreadable: shown as missing */
          }
        post({ type: 'embedded', name, text: body, board });
      });
    },
    paste: m =>
      pasteImage(doc.uri, String(m.ext), String(m.data)).then(
        r => r && post({ type: 'pasted', ...r }),
        err => vscode.window.showWarningMessage(`Could not save the pasted image: ${err.message}`),
      ),
    resolve(m) {
      const src = String(m.name);
      if (/^https?:/i.test(src)) post({ type: 'resolved', name: src, src });
      else
        resolve(decode(src), doc.uri).then(uri =>
          post({ type: 'resolved', name: src, src: uri ? panel.webview.asWebviewUri(uri).toString() : '' }),
        );
    },
  };
  return m => {
    if (Object.hasOwn(handlers, m.type)) return handlers[m.type](m);
  };
}

module.exports = { editorMessages };
