// @ts-check
// Where things are in the workspace: the vault root, vault-relative paths, files, and the `.obsidian` settings.
const vscode = require('vscode');
const path = require('path');

const VIEW = 'gemd.markdown';

const EXCLUDE = '**/node_modules/**';

/**
 * @returns {import("vscode").Uri}
 */
const activeUri = () =>
  /** @type {{ uri?: vscode.Uri } | undefined} */ (vscode.window.tabGroups.activeTabGroup.activeTab?.input)?.uri;

/**
 * @param {string} p
 * @returns {string}
 */
const noteName = p => path.posix.basename(p).replace(/\.md$/i, '').toLowerCase();

/**
 * @returns {import("vscode").Uri}
 */
const vaultRoot = () => vscode.workspace.workspaceFolders?.[0]?.uri;

const rootPath = () => vaultRoot()?.path.replace(/\/$/, '');

/**
 * @param {import("vscode").Uri} uri
 * @returns {string | null}
 */
const rel = uri => {
  const r = rootPath();
  return r != null && uri?.path?.startsWith(r + '/') ? uri.path.slice(r.length + 1) : null;
};

/**
 * @param {string} p
 * @returns {import("vscode").Uri}
 */
const abs = p => vscode.Uri.joinPath(vaultRoot(), p);

/**
 * @param {import("vscode").Uri} uri
 * @returns {Promise<string>}
 */
const readText = async uri => Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');

/**
 * @param {import("vscode").Uri} u
 * @returns {Promise<boolean>}
 */
const exists = async u => {
  try {
    await vscode.workspace.fs.stat(u);
    return true;
  } catch {
    return false;
  }
};

/**
 * @param {import("vscode").Uri} u
 * @returns {Promise<boolean>}
 */
const isDir = async u => {
  try {
    return (await vscode.workspace.fs.stat(u)).type === vscode.FileType.Directory;
  } catch {
    return false;
  }
};

/**
 * @param {string} p vault-relative path
 * @returns {Promise<Record<string, unknown>>} the parsed file, `{}` when it is missing or not an object
 */
const readJson = async p => {
  try {
    return JSON.parse(await readText(abs(p))) || {};
  } catch {
    return {};
  }
};

/**
 * @returns {Promise<AppConfig>}
 */
const appConfig = async () => (vaultRoot() ? await readJson('.obsidian/app.json') : {});

/**
 * @param {string[]} list
 * @returns {Promise<string>}
 */
const firstFolder = async list => {
  for (const f of list) if (!f || (await isDir(abs(f)))) return f;
  return '';
};

/**
 * @param {string} s
 * @returns {string}
 */
const decode = s => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * @returns {number}
 */
const tabCount = () => vscode.window.tabGroups.all.reduce((n, g) => n + g.tabs.length, 0);

/**
 * A WorkspaceEdit that replaces the given line/character ranges (the shape the webview sends) in one file.
 * @param {import("vscode").Uri} uri
 * @param {LineChange[]} changes
 * @returns {import("vscode").WorkspaceEdit}
 */
const replaceEdit = (uri, changes) => {
  const edit = new vscode.WorkspaceEdit();
  for (const c of changes) edit.replace(uri, new vscode.Range(c.from.line, c.from.ch, c.to.line, c.to.ch), c.insert);
  return edit;
};

module.exports = {
  EXCLUDE,
  VIEW,
  abs,
  activeUri,
  appConfig,
  decode,
  exists,
  firstFolder,
  isDir,
  noteName,
  readJson,
  readText,
  rel,
  replaceEdit,
  tabCount,
  vaultRoot,
};
