// @ts-check
// Commands that make notes: new note or board, today's daily note, a template into the open note.
const vscode = require('vscode');
const V = require('../core/vault.mjs');
const D = require('../core/dates.mjs');
const { notePlace, visible } = require('../mcp/files.mjs');
const path = require('path');
const {
  VIEW,
  abs,
  activeUri,
  appConfig,
  exists,
  firstFolder,
  readJson,
  readText,
  rel,
  vaultRoot,
} = require('./workspace.js');
const { vaultIndex } = require('./vaultIndex.js');
const { panels } = require('./panels.js');
const { plain } = require('./safeText.js');

const BOARD =
  '---\n\nkanban-plugin: board\n\n---\n\n## To Do\n\n\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%\n';

/**
 * Like Obsidian: `Untitled.md`, `Untitled 1.md`, ... in `dir`; an existing note of that exact name just opens.
 * @param {import("vscode").Uri} dir
 * @param {string} name
 * @param {string} [body='']
 * @param {boolean} [number=false]
 * @returns {Promise<void>}
 */
async function createNote(dir, name, body = '', number = false) {
  let uri = vscode.Uri.joinPath(dir, name + '.md');
  for (let i = 1; number && (await exists(uri)); i++) uri = vscode.Uri.joinPath(dir, `${name} ${i}.md`);
  if (!(await exists(uri))) await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(body));
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
}

/**
 * @param {boolean} board a Kanban board instead of a note
 * @returns {Promise<void>}
 */
async function newNote(board) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const name = await vscode.window.showInputBox({
    prompt: board ? 'Board name' : 'Note name',
    value: 'Untitled',
    valueSelection: [0, 8],
  });
  if (!name?.trim()) return;
  // Where app.json puts new notes: the vault root, the active note's folder, or a set folder.
  const folder = await firstFolder(V.newNoteFolders(await appConfig(), rel(activeUri()) || ''));
  await createNote(folder ? abs(folder) : root, name.trim().replace(/\.md$/i, ''), board ? BOARD : '', true);
}

/**
 * May a path from the vault's own settings be used for a note? A cloned vault can name `.claude` or a symlink there.
 * @param {string} p vault-relative
 * @returns {boolean}
 */
function allowedPlace(p) {
  const root = vaultRoot();
  if (root?.scheme !== 'file') return visible(p);
  try {
    notePlace(root.fsPath, p);
    return true;
  } catch {
    return false;
  }
}

/**
 * The core Daily notes plugin: today's note from `.obsidian/daily-notes.json` (folder, moment format, template), made
 * when missing.
 * @returns {Promise<string>}
 */
async function openToday() {
  if (!vaultRoot()) return vscode.window.showInformationMessage('Open a vault folder first.');
  const [daily, app] = await Promise.all([readJson('.obsidian/daily-notes.json'), appConfig()]);
  const now = new Date(),
    day = D.dailyNote(daily, app, now);
  if (!day)
    return vscode.window.showWarningMessage(
      'The daily note settings in .obsidian/daily-notes.json point outside the vault.',
    );
  const { folders, name, template } = day;
  const folder = await firstFolder(folders);
  if (folders.length === 1 && folder !== folders[0])
    return vscode.window.showWarningMessage(plain(`Daily notes folder "${daily.folder}" does not exist.`));
  const ix = await vaultIndex(),
    p = (folder ? folder + '/' : '') + name + '.md';
  const target = ix.get(p) || p,
    source = template && (ix.get(template) || template);
  for (const place of [target, source])
    if (place && !allowedPlace(place))
      return vscode.window.showWarningMessage(
        plain(`The daily note settings point to "${place}". Gemd uses only .md files inside the vault, outside dot folders.`),
      );
  const uri = abs(target);
  if (!(await exists(uri))) {
    let body = '';
    if (source) {
      try {
        body = D.fillTemplate(await readText(abs(source)), { title: name }, {}, now);
      } catch {
        return vscode.window.showWarningMessage(plain(`Daily note template "${template}" not found.`));
      }
    }
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(body));
    ix.add(p);
  }
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
}

/**
 * The core Templates plugin: pick a note in the template folder of `.obsidian/templates.json` and insert it at the
 * cursor, with `{{title}}`, `{{date}}` and `{{time}}` filled in.
 * @returns {Promise<string>}
 */
async function insertTemplate() {
  const target = activeUri();
  if (!vaultRoot() || !target || !/\.md$/i.test(target.path))
    return vscode.window.showInformationMessage('Open a note in a vault first.');
  const cfg = /** @type {{ folder?: string, dateFormat?: string, timeFormat?: string }} */ (
    await readJson('.obsidian/templates.json')
  );
  const folder = V.inVault(cfg.folder);
  if (folder == null)
    return vscode.window.showWarningMessage('The template folder in .obsidian/templates.json is outside the vault.');
  if (!folder)
    return vscode.window.showInformationMessage(
      'No template folder: set one in Obsidian under Templates, or in .obsidian/templates.json.',
    );
  const ix = await vaultIndex(),
    lo = folder.toLowerCase() + '/';
  const items = ix
    .paths()
    .filter(p => p.toLowerCase().startsWith(lo) && /\.md$/i.test(p))
    .sort()
    .map(p => ({
      label: path.posix.basename(p, '.md'),
      description: path.posix.dirname(p.slice(lo.length)).replace(/^\.$/, ''),
      p,
    }));
  if (!items.length) return vscode.window.showInformationMessage(plain(`No templates in ${folder}.`));
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Insert template' });
  if (!pick) return;
  const text = D.fillTemplate(
    await readText(abs(pick.p)),
    { title: path.posix.basename(target.path, '.md') },
    cfg,
  );
  const entry = panels.get(target.toString()),
    ed = vscode.window.activeTextEditor;
  if (entry?.ready) entry.panel.webview.postMessage({ type: 'insert', text });
  else if (ed?.document.uri.toString() === target.toString())
    await ed.edit(b => ed.selections.forEach(sel => b.replace(sel, text)));
}

module.exports = { createNote, insertTemplate, newNote, openToday };
