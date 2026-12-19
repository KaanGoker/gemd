// @ts-check
// The custom editor: one webview per note, kept in step with the VS Code document.
const vscode = require('vscode');
const hidden = require('./hidden.js');
const { makeNonce, ownFiles, policy, remoteImages } = require('./csp.js');
const { panels } = require('./panels.js');
const { noteSync } = require('./noteSync.js');
const { embeddedBoards } = require('./embeddedBoards.js');
const { liveEmbeds } = require('./liveEmbeds.js');
const { fontSize } = require('./viewState.js');
const { editorMessages } = require('./editorMessages.js');
const { baseMessages } = require('./bases/messages.js');

function html(webview, ext) {
  const res = p => webview.asWebviewUri(vscode.Uri.joinPath(ext, p));
  const nonce = makeNonce(),
    src = webview.cspSource,
    csp = policy(nonce, { img: `${src}${remoteImages()} data:`, style: src, font: src });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${res('media/katex/katex.min.css')}"><link rel="stylesheet" href="${res('media/style.css')}"><link rel="stylesheet" href="${res('media/bases.css')}"><link rel="stylesheet" href="${res('media/features.css')}"></head>
<body><div id="bar" hidden></div><div id="root"></div><script nonce="${nonce}" src="${res('dist/webview.js')}"></script></body></html>`;
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {import("vscode").CustomTextEditorProvider}
 */
function provider(ctx) {
  return {
    resolveCustomTextEditor(doc, panel) {
      panel.webview.options = {
        enableScripts: true,
        localResourceRoots: [
          ...ownFiles(ctx.extensionUri),
          vscode.Uri.joinPath(doc.uri, '..'),
          ...(vscode.workspace.workspaceFolders || []).map(f => f.uri),
        ],
      };
      panel.webview.html = html(panel.webview, ctx.extensionUri);
      const key = doc.uri.toString(),
        entry = { panel, ready: false };
      panels.set(key, entry);
      const sync = noteSync(doc, panel, uri => entry.board(uri));
      const boards = embeddedBoards(panel, sync.enqueue);
      const live = liveEmbeds(m => panel.webview.postMessage(m), boards.text, doc.uri);
      entry.board = uri => {
        boards.changed(uri);
        live.changed(uri);
      };
      const bases = baseMessages({ webview: panel.webview, uri: doc.uri });
      const cfg = vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration('gemd.fontSize')) panel.webview.postMessage({ type: 'font', fontSize: fontSize() });
        if (e.affectsConfiguration('gemd.hiddenText.warn'))
          panel.webview.postMessage({ type: 'hiddenText', on: hidden.on() });
      });
      panel.onDidDispose(() => {
        if (panels.get(key) === entry) panels.delete(key);
        sync.dispose();
        cfg.dispose();
        boards.flush();
        bases.dispose();
        live.dispose();
      });
      panel.webview.onDidReceiveMessage(editorMessages(ctx, doc, panel, entry, sync, boards, bases, live));
    },
  };
}

module.exports = { provider };
