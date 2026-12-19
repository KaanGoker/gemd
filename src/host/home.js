// @ts-check
// The empty-area page Obsidian shows when every tab is closed.
const vscode = require('vscode');
const { makeNonce, policy } = require('./csp.js');
const { tabCount } = require('./workspace.js');

// The empty-area page Obsidian shows when every tab is closed.
let home = null;

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {void}
 */
function showHome(ctx) {
  if (home) return home.reveal();
  home = vscode.window.createWebviewPanel('gemd.home', 'New tab', vscode.ViewColumn.Active, { enableScripts: true });
  home.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'tab.png');
  const nonce = makeNonce();
  const btn = (cmd, label, key) =>
    `<button data-cmd="${cmd}"><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  home.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy(nonce)}">
<style>body{height:100vh;margin:0;display:flex;align-items:center;justify-content:center;font:15px -apple-system,"Segoe UI",sans-serif;color:var(--vscode-foreground)}
div{display:flex;flex-direction:column;gap:10px;min-width:220px}
button{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:10px 16px;border-radius:22px;border:1px solid var(--vscode-panel-border,#8884);background:none;color:inherit;font:inherit;cursor:pointer}
button:hover{background:var(--vscode-list-hoverBackground)}kbd{font:12px var(--vscode-editor-font-family,monospace);padding:2px 6px;border-radius:4px;background:var(--vscode-keybindingLabel-background,#8882)}</style></head>
<body><div>${btn('gemd.newNote', 'New note', 'Ctrl + N')}${btn('gemd.newBoard', 'New board')}${btn('workbench.action.quickOpen', 'Go to file', 'Ctrl + P')}</div>
<script nonce="${nonce}">const api=acquireVsCodeApi();document.onclick=e=>{const b=e.target.closest('button');if(b)api.postMessage(b.dataset.cmd)}</script></body></html>`;
  home.webview.onDidReceiveMessage(cmd => {
    if (['gemd.newNote', 'gemd.newBoard', 'workbench.action.quickOpen'].includes(cmd))
      vscode.commands.executeCommand(cmd);
  });
  home.onDidDispose(() => {
    home = null;
  });
}

/**
 * A note or board just opened from the page replaces it, like an Obsidian tab.
 * @param {import("vscode").ExtensionContext} ctx
 * @param {() => boolean} isVault
 * @returns {import("vscode").Disposable}
 */
const watchTabs = (ctx, isVault) =>
  vscode.window.tabGroups.onDidChangeTabs(e => {
    if (!isVault()) return;
    if (home && e.opened.length && tabCount() > 1) home.dispose();
    else if (
      !home &&
      e.closed.length &&
      tabCount() === 0 &&
      !e.closed.some(t => /** @type {{ viewType?: string }} */ (t.input)?.viewType?.endsWith('gemd.home'))
    )
      showHome(ctx);
  });

module.exports = { showHome, watchTabs };
