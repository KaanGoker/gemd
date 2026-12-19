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
const { plain } = require('./safeText.js');
const { pasteImage } = require('./pasteImage.js');

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").TextDocument} doc
 * @param {import("vscode").WebviewPanel} panel
 * @param {import('./panels.js').OpenNote} entry
 * @param {ReturnType<typeof import('./noteSync.js').noteSync>} sync
 * @param {ReturnType<typeof import('./embeddedBoards.js').embeddedBoards>} boards
 * @param {ReturnType<typeof import('./bases/messages.js').baseMessages>} bases
 * @param {ReturnType<typeof import('./liveEmbeds.js').liveEmbeds>} live
 * @returns {(m: ToHost) => unknown}
 */
function editorMessages(ctx, doc, panel, entry, sync, boards, bases, live) {
  const key = doc.uri.toString();
  /** @param {ToWebview} m */
  const post = m => panel.webview.postMessage(m);
  /** @type {MessageHandlers} */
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
        mermaid: panel.webview
          .asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'mermaid.js'))
          .toString(),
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
    warn: m => vscode.window.showWarningMessage(plain(m.text)),
    copy: m =>
      vscode.env.clipboard.writeText(String(m.text)).then(() => vscode.window.setStatusBarMessage('Link copied', 2000)),
    // The name comes from card text: one file name next to the board, never a path.
    newNote(m) {
      const name = String(m.name);
      if (name.trim() && !/[\\/]/.test(name)) return createNote(vscode.Uri.joinPath(doc.uri, '..'), name);
    },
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
          board = false,
          base = false;
        // A Kanban file embeds as a live board, whole; the host keeps which file it is for the edits that follow.
        if (u)
          try {
            const raw = await boards.text(u);
            base = /\.base$/i.test(u.path);
            board = !base && !sub && isKanban(raw.replace(/\r\n/g, '\n'));
            if (board) boards.add(name, u);
            else live.add(name, u, sub, base);
            body = board ? raw : base ? raw : section(raw, sub);
          } catch {
            /* unreadable: shown as missing */
          }
        post({ type: 'embedded', name, text: body, board, base });
      });
    },
    paste: m =>
      pasteImage(doc.uri, String(m.ext), String(m.data)).then(
        r => r && post({ type: 'pasted', ...r }),
        err => vscode.window.showWarningMessage(plain(`Could not save the pasted image: ${err.message}`)),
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
    if (typeof m?.type === 'string' && Object.hasOwn(handlers, m.type))
      return /** @type {(m: ToHost) => unknown} */ (handlers[m.type])(m);
  };
}

module.exports = { editorMessages };
