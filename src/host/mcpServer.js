// @ts-check
// MCP: agents get the vault tools of dist/mcp.js, through the VS Code provider API or a copied setup.
const vscode = require('vscode');
const { mcpSetup, setupDoc } = require('../mcp/setup.mjs');

// MCP: agents get the vault tools of dist/mcp.js. VS Code agent mode finds the server through the provider API;
// older hosts and Cursor have no vscode.lm.registerMcpServerDefinitionProvider, so there the copy command is the way.
const mcpScript = ctx => vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'mcp.js').fsPath;

// On when the user or the workspace asks for it: the settings file of a vault can add the approval, not take it away.
const approveWrites = () => {
  const cfg = vscode.workspace.getConfiguration('gemd'),
    key = 'mcp.approveWrites';
  return !!cfg.get(key, false) || cfg.inspect(key)?.globalValue === true;
};

/**
 * @typedef {new (label: string, command: string, args: string[], env: Record<string, string>, version?: string)
 *   => object} StdioDefinition
 */

/**
 * @typedef {object} McpApi The parts of the VS Code API for MCP servers that the typings of 1.90 do not have.
 * @property {{ registerMcpServerDefinitionProvider?: (id: string, provider: object) => import("vscode").Disposable }}
 *   [lm]
 * @property {StdioDefinition} [McpStdioServerDefinition]
 */

/**
 * @param {import("vscode").ExtensionContext} ctx
 */
function registerMcp(ctx) {
  // These two arrived after the VS Code version the typings follow.
  const api = /** @type {McpApi} */ (/** @type {unknown} */ (vscode));
  if (
    typeof api.lm?.registerMcpServerDefinitionProvider !== 'function' ||
    typeof api.McpStdioServerDefinition !== 'function'
  )
    return;
  const changed = new vscode.EventEmitter();
  ctx.subscriptions.push(
    changed,
    vscode.workspace.onDidGrantWorkspaceTrust(() => changed.fire()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire()),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('gemd.mcp.approveWrites')) changed.fire();
    }),
    api.lm.registerMcpServerDefinitionProvider('gemd.vault', {
      onDidChangeMcpServerDefinitions: changed.event,
      provideMcpServerDefinitions: () =>
        (vscode.workspace.isTrusted === false ? [] : vscode.workspace.workspaceFolders || [])
          .filter(f => f.uri.scheme === 'file')
          .slice(0, 1)
          .map(
            f =>
              // process.execPath is the editor's own Node.js; ELECTRON_RUN_AS_NODE makes the desktop binary act as
              // plain node.
              new api.McpStdioServerDefinition(
                'Gemd vault',
                process.execPath,
                [
                  mcpScript(ctx),
                  f.uri.fsPath,
                  ...(approveWrites() ? ['--approve'] : []),
                ],
                { ELECTRON_RUN_AS_NODE: '1' },
                ctx.extension?.packageJSON?.version,
              ),
          ),
    }),
  );
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {Promise<string>}
 */
async function copyMcpSetup(ctx) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return vscode.window.showInformationMessage('Open your vault folder first.');
  const setup = mcpSetup(mcpScript(ctx), root.fsPath);
  if (setup.claude) await vscode.env.clipboard.writeText(setup.claude);
  await vscode.window.showTextDocument(
    await vscode.workspace.openTextDocument({ language: 'jsonc', content: setupDoc(setup) }),
  );
  if (setup.claude)
    vscode.window.showInformationMessage(
      'Gemd: the Claude Code command is on the clipboard. The Cursor setup is in the new tab.',
    );
  else
    vscode.window.showWarningMessage(
      'Gemd: the folder path has characters a shell would run, so no command was copied. The setup tab shows the paths.',
    );
}

module.exports = { copyMcpSetup, registerMcp };
