// @ts-check
// The extension host entry: registers every part and wires them together.
const vscode = require('vscode');
const nav = require('./navigation.js');
const approvals = require('./approvals.js');
const hidden = require('./hidden.js');
const demo = require('./demo.js');
const { boardFile } = require('./panels.js');
const { plain } = require('./safeText.js');
const { VIEW, abs, activeUri, rel, tabCount } = require('./workspace.js');
const { openAt } = require('./openLinks.js');
const { Backlinks, linkMention } = require('./backlinks.js');
const { insertTemplate, newNote, openToday } = require('./noteCommands.js');
const { showHome, watchTabs } = require('./home.js');
const { goToFolder } = require('./goToFolder.js');
const { askOnce, detectVault, isVault, useHere } = require('./onboarding.js');
const { copyMcpSetup, registerMcp } = require('./mcpServer.js');
const { vaultIndex, watchIndex } = require('./vaultIndex.js');
const { provider } = require('./editorProvider.js');
const { updateLinks } = require('./renameLinks.js');
const { BASE_VIEW, baseProvider } = require('./bases/editor.js');
const { watchNotes: watchBaseNotes } = require('./bases/notes.js');
const { configureRunner } = require('./bases/query.js');

// The note watcher: the backlinks index follows file changes, embedded boards redraw when their file changes.
function watchNotes(backlinks, navigation) {
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.md');
  const baseFiles = vscode.workspace.createFileSystemWatcher('**/*.base');
  const reindex = uri => {
    if (backlinks.index && !uri.path.includes('/node_modules/'))
      backlinks.read(uri).then(() => {
        backlinks.refresh();
        navigation.graphChanged();
      });
  };
  return [
    watcher,
    baseFiles,
    baseFiles.onDidChange(boardFile),
    watcher.onDidChange(reindex),
    watcher.onDidChange(boardFile),
    watcher.onDidCreate(reindex),
    watcher.onDidDelete(uri => {
      backlinks.drop(uri);
      backlinks.refresh();
      navigation.graphChanged();
    }),
  ];
}

const openWith = (uri, viewType) => vscode.commands.executeCommand('vscode.openWith', uri || activeUri(), viewType);

function registerCommands(ctx) {
  const command = vscode.commands.registerCommand;
  return [
    command('gemd.openAt', openAt),
    command('gemd.linkMention', linkMention),
    command('gemd.openToday', openToday),
    command('gemd.insertTemplate', insertTemplate),
    command('gemd.open', uri => openWith(uri, /\.base$/i.test((uri || activeUri())?.path || '') ? BASE_VIEW : VIEW)),
    command('gemd.newNote', () => newNote(false)),
    command('gemd.newBoard', () => newNote(true)),
    command('gemd.home', () => showHome(ctx)),
    command('gemd.goToFolder', goToFolder),
    command('gemd.useHere', useHere),
    command('gemd.copyMcpConfig', () => copyMcpSetup(ctx)),
    // The webview applies Ctrl+B, I, K, / and E itself; this keeps VS Code from also running its own command for the
    // key.
    command('gemd.formatKey', () => {}),
    command('gemd.openText', uri => openWith(uri, 'default')),
  ];
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @returns {Promise<void>}
 */
async function activate(ctx) {
  configureRunner(vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'basesWorker.js').fsPath);
  const backlinks = new Backlinks();
  const navigation = nav.register(ctx, { notes: backlinks, vaultIndex, rel, abs, activeUri, openAt });
  ctx.subscriptions.push(
    vscode.window.registerCustomEditorProvider(BASE_VIEW, baseProvider(ctx), {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerCustomEditorProvider(VIEW, provider(ctx), {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.window.registerTreeDataProvider('gemd.backlinks', backlinks),
    vscode.window.tabGroups.onDidChangeTabs(() => backlinks.refresh()),
    ...watchNotes(backlinks, navigation),
    vscode.workspace.onDidRenameFiles(e => {
      if (isVault()) updateLinks(e.files);
    }),
    ...watchIndex(),
    ...watchBaseNotes(),
    ...registerCommands(ctx),
    watchTabs(ctx, isVault),
  );
  try {
    approvals.register(ctx);
  } catch (err) {
    console.error('Gemd: approvals not watched', err);
  }
  try {
    registerMcp(ctx);
  } catch (err) {
    console.error('Gemd: MCP server not registered', err);
  }
  await detectVault();
  hidden.register(ctx);
  demo.register(ctx).catch(err => console.error("Gemd: what's new", err));
  vscode.commands.executeCommand('setContext', 'gemd.isVault', isVault());
  if (isVault() && tabCount() === 0) showHome(ctx);
  askOnce(ctx).catch(err => vscode.window.showWarningMessage(plain(`Gemd: ${err.message}`)));
}

module.exports = { activate };
