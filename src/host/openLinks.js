// @ts-check
// Opening links: resolving a link to a file (Obsidian rules), opening a note at a line, a link to a missing note.
const V = require('../core/vault.mjs');
const path = require('path');
const vscode = require('vscode');
const { EXCLUDE, VIEW, abs, appConfig, firstFolder, rel } = require('./workspace.js');
const { indexed, vaultIndex } = require('./vaultIndex.js');
const { reveal } = require('./panels.js');
const { plain } = require('./safeText.js');
const { splitLink } = require('../core/links.mjs');

/**
 * Next to the current note first (relative Markdown links, Notion exports), then Obsidian style:
 * `[[name]]` or `[[folder/name]]` anywhere in the workspace, extension optional for notes, shortest path wins.
 * shortcut: case-sensitive match on Linux, Obsidian is case-insensitive; upgrade if links miss.
 * @param {string} link
 * @param {import("vscode").Uri} [from]
 * @returns {Promise<import("vscode").Uri | undefined>}
 */
async function resolve(link, from) {
  const src = from && rel(from);
  if (src != null) {
    const p = V.resolve(await vaultIndex(), link, src);
    return p ? abs(p) : undefined;
  }
  const file = link.split('#')[0].trim();
  if (!file) return undefined;
  const target = path.posix.extname(file) ? file : file + '.md';
  if (from) {
    const near = vscode.Uri.joinPath(from, '..', target);
    try {
      await vscode.workspace.fs.stat(near);
      return near;
    } catch {
      /* not next to it, search below */
    }
  }
  const hits = await vscode.workspace.findFiles('**/' + target.replace(/[[\]{}*?]/g, '?'), EXCLUDE, 50);
  return hits.filter(u => u.path.endsWith('/' + target)).sort((a, b) => a.path.length - b.path.length)[0];
}

/**
 * A note in Gemd, at a 0-based line (the line of a link, a heading or a board card) when one is given.
 * @param {import("vscode").Uri} uri
 * @param {number} [line]
 * @returns {Promise<void>}
 */
async function openAt(uri, line) {
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
  if (line != null) reveal(uri, undefined, line);
}

/**
 * @param {string} link
 * @param {import("vscode").Uri} from
 * @returns {Promise<unknown>}
 */
async function openLink(link, from) {
  const sub = splitLink(link)[1];
  if (!splitLink(link)[0]) return sub ? reveal(from, sub) : undefined;
  let uri = await resolve(link, from);
  if (!uri) {
    const file = link.split('#')[0].trim();
    if (!file || (path.posix.extname(file) && !file.endsWith('.md')))
      return vscode.window.showInformationMessage(plain(`No file found for ${link}`));
    // Like Obsidian, a link to a missing note creates it; here next to the current note, and only after a yes.
    const name = file.endsWith('.md') ? file : file + '.md';
    if ((await vscode.window.showInformationMessage(`Create ${plain(name)}?`, { modal: true }, 'Create')) !== 'Create') return;
    const src = rel(from);
    const target =
      src == null ? null : V.noteFromLink(file, await firstFolder(V.newNoteFolders(await appConfig(), src)), src);
    if (src != null && target == null) return vscode.window.showWarningMessage(plain(`${link} points outside the vault.`));
    uri = src == null ? vscode.Uri.joinPath(from, '..', name) : abs(target);
    if (src != null) await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
    await vscode.workspace.fs.writeFile(uri, new Uint8Array());
    indexed(ix => ix.add(rel(uri)));
  }
  await vscode.commands.executeCommand(
    uri.path.endsWith('.md') ? 'vscode.openWith' : 'vscode.open',
    uri,
    ...(uri.path.endsWith('.md') ? [VIEW] : []),
  );
  if (sub && uri.path.endsWith('.md')) reveal(uri, sub);
}

module.exports = { openAt, openLink, resolve };
