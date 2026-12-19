// @ts-check
// "What's new" tour: the demo vault copy, the demo commands and the one-time notice after an update.
const vscode = require('vscode');
const { DEMO_MARK, fillDates, hiddenNote, agentEdit, shouldShowNews, minorOf } = require('../core/demo.mjs');

const VIEW = 'gemd.markdown';
const TOUR = 'kaangoker.gemd-notes#gemd.whatsNew';
const enc = s => new TextEncoder().encode(s);
const dec = b => new TextDecoder().decode(b);
const exists = async u => {
  try {
    await vscode.workspace.fs.stat(u);
    return true;
  } catch {
    return false;
  }
};
const showTour = () => vscode.commands.executeCommand('workbench.action.openWalkthrough', TOUR, false);

const demoCopy = ctx => vscode.Uri.joinPath(ctx.globalStorageUri, 'demo-vault');
// Only the copy Gemd made: a marker file alone proves nothing, any vault can carry one. Windows may write the drive
// letter in either case.
const isDemoCopy = (ctx, root) => root?.path.toLowerCase() === demoCopy(ctx).path.toLowerCase();

// The open folder when it is a demo vault copy, else undefined.
async function demoRoot(ctx) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  return isDemoCopy(ctx, root) && (await exists(vscode.Uri.joinPath(root, DEMO_MARK))) ? root : undefined;
}

// A fresh copy of media/demo-vault in the extension's global storage, dates filled in, opened in a new window.
async function openDemo(ctx) {
  const dest = demoCopy(ctx);
  try {
    await vscode.workspace.fs.delete(dest, { recursive: true, useTrash: false });
  } catch {
    /* first copy */
  }
  await vscode.workspace.fs.createDirectory(ctx.globalStorageUri);
  await vscode.workspace.fs.copy(vscode.Uri.joinPath(ctx.extensionUri, 'media', 'demo-vault'), dest, {
    overwrite: true,
  });
  const board = vscode.Uri.joinPath(dest, 'Boards', 'Tasks.md');
  await vscode.workspace.fs.writeFile(board, enc(fillDates(dec(await vscode.workspace.fs.readFile(board)))));
  await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dest, 'Hidden Text.md'), enc(hiddenNote()));
  // The new window opens the tour again, at the steps.
  await ctx.globalState.update('gemd.demoTour', true);
  await vscode.commands.executeCommand('vscode.openFolder', dest, { forceNewWindow: true });
}

async function needDemo(ctx) {
  const root = await demoRoot(ctx);
  if (root) return root;
  const pick = await vscode.window.showInformationMessage(
    'This step works in the Gemd demo vault. Open it in a new window?',
    'Open Demo Vault',
  );
  if (pick) await openDemo(ctx);
}

// Open a demo note (a path from the vault root) in Gemd.
async function demoOpen(ctx, file) {
  const root = await needDemo(ctx);
  if (root && typeof file === 'string')
    await vscode.commands.executeCommand(
      'vscode.openWith',
      vscode.Uri.joinPath(root, ...file.split('/')),
      file.endsWith('.base') ? 'gemd.base' : VIEW,
    );
}

// Stand in for an agent: with Weather App.md and the board open in Gemd, change both files on disk.
async function demoChange(ctx) {
  const root = await needDemo(ctx);
  if (!root) return;
  const note = vscode.Uri.joinPath(root, 'Weather App.md'),
    board = vscode.Uri.joinPath(root, 'Boards', 'Tasks.md');
  await vscode.commands.executeCommand('vscode.openWith', board, VIEW);
  await vscode.commands.executeCommand('vscode.openWith', note, VIEW);
  // Give both editors a moment to load the text they compare against.
  await new Promise(r => setTimeout(r, 1500));
  const r = agentEdit(dec(await vscode.workspace.fs.readFile(note)), dec(await vscode.workspace.fs.readFile(board)));
  await vscode.workspace.fs.writeFile(note, enc(r.note));
  await vscode.workspace.fs.writeFile(board, enc(r.board));
  vscode.window.showInformationMessage(
    'Gemd: an "agent" added a line to Weather App.md and a card to Boards/Tasks.md. See the marks and the changes badge.',
  );
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {Promise<unknown>}
 */
async function register(ctx) {
  ctx.subscriptions.push(
    vscode.commands.registerCommand('gemd.whatsNew', showTour),
    vscode.commands.registerCommand('gemd.openDemo', () => openDemo(ctx)),
    vscode.commands.registerCommand('gemd.demoOpen', file => demoOpen(ctx, file)),
    vscode.commands.registerCommand('gemd.demoChange', () => demoChange(ctx)),
  );
  if (ctx.globalState.get('gemd.demoTour') && (await demoRoot(ctx))) {
    await ctx.globalState.update('gemd.demoTour', false);
    return showTour();
  }
  const version = ctx.extension?.packageJSON?.version || '';
  if (!shouldShowNews(version, ctx.globalState.get('gemd.newsSeen'))) return;
  await ctx.globalState.update('gemd.newsSeen', minorOf(version));
  const pick = await vscode.window.showInformationMessage(
    `Gemd ${minorOf(version)}: see what's new`,
    'Show me',
    'Later',
  );
  if (pick === 'Show me') showTour();
}

module.exports = { isDemoCopy, register };
