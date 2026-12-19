// @ts-check
// The custom editor for `.base` files: a table or cards view of the vault's notes. The file itself is only read.
const vscode = require('vscode');
const { fontSize } = require('../viewState.js');
const { makeNonce, ownFiles, policy } = require('../csp.js');
const { baseMessages } = require('./messages.js');

const BASE_VIEW = 'gemd.base';

function html(webview, ext) {
  const res = p => webview.asWebviewUri(vscode.Uri.joinPath(ext, p));
  const nonce = makeNonce(),
    src = webview.cspSource,
    csp = policy(nonce, { img: `${src} data:`, style: src });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${res('media/style.css')}"><link rel="stylesheet" href="${res('media/bases.css')}"></head>
<body class="base-page"><div id="root"></div><script nonce="${nonce}" src="${res('dist/base.js')}"></script></body></html>`;
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {import("vscode").CustomTextEditorProvider}
 */
function baseProvider(ctx) {
  return {
    resolveCustomTextEditor(doc, panel) {
      const { webview } = panel;
      webview.options = {
        enableScripts: true,
        localResourceRoots: [
          ...ownFiles(ctx.extensionUri),
          ...(vscode.workspace.workspaceFolders || []).map(f => f.uri),
        ],
      };
      webview.html = html(webview, ctx.extensionUri);
      const bases = baseMessages({ webview, uri: doc.uri, text: () => doc.getText() });
      const cfg = vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration('gemd.fontSize')) webview.postMessage({ type: 'font', fontSize: fontSize() });
      });
      panel.onDidDispose(() => {
        bases.dispose();
        cfg.dispose();
      });
      webview.onDidReceiveMessage(m => {
        if (m?.type === 'ready') webview.postMessage({ type: 'font', fontSize: fontSize() });
        else if (typeof m?.type === 'string' && Object.hasOwn(bases.handlers, m.type)) bases.handlers[m.type](m);
      });
    },
  };
}

module.exports = { BASE_VIEW, baseProvider };
