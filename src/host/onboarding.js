// @ts-check
// Is this folder an Obsidian vault, and the one-time offer to open its notes in Gemd.
const vscode = require('vscode');
const { shouldAsk, withGemd } = require('../core/onboard.mjs');
const { VIEW, vaultRoot } = require('./workspace.js');

let vault = false;

/**
 * `*.md` opens in Gemd in this workspace only (never user settings), then the open note switches over.
 * @returns {Promise<string>}
 */
async function useHere() {
  if (!vscode.workspace.workspaceFolders?.length) return vscode.window.showInformationMessage('Open a folder first.');
  const cfg = vscode.workspace.getConfiguration('workbench');
  await cfg.update(
    'editorAssociations',
    { ...withGemd(cfg.inspect('editorAssociations')?.workspaceValue, VIEW), '*.base': 'gemd.base' },
    vscode.ConfigurationTarget.Workspace,
  );
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = /** @type {{ uri?: import("vscode").Uri, viewType?: string } | undefined} */ (tab?.input);
  if (!input?.uri || input.viewType || !/\.md$/i.test(input.uri.path)) return;
  await vscode.commands.executeCommand('vscode.openWith', input.uri, VIEW);
  // openWith adds a Gemd tab next to the text tab; the text tab goes unless it has unsaved edits.
  if (!tab.isDirty) await vscode.window.tabGroups.close(tab);
}

const YES = 'Yes, in this workspace';

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {Promise<void>}
 */
async function askOnce(ctx) {
  const assoc = vscode.workspace.getConfiguration('workbench').get('editorAssociations');
  if (
    !shouldAsk({
      vault: isVault(),
      assoc,
      never: ctx.globalState.get('gemd.neverAsk'),
      asked: ctx.workspaceState.get('gemd.asked'),
    })
  )
    return;
  await ctx.workspaceState.update('gemd.asked', true);
  const pick = await vscode.window.showInformationMessage(
    'Open notes in this vault with Gemd?',
    {},
    YES,
    'Not now',
    'Never',
  );
  if (pick === YES) await useHere();
  else if (pick === 'Never') await ctx.globalState.update('gemd.neverAsk', true);
}

/**
 * @returns {boolean}
 */
const isVault = () => vault;

/**
 * Only an Obsidian vault gets Ctrl+N for notes and the New tab page.
 * @returns {Promise<void>}
 */
async function detectVault() {
  const root = vaultRoot();
  try {
    if (root) {
      await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, '.obsidian'));
      vault = true;
    }
  } catch {
    /* not a vault */
  }
}

module.exports = { askOnce, detectVault, isVault, useHere };
