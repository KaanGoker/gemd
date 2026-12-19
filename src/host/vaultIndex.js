// @ts-check
// One index of the vault's files, built once and kept current by the file watcher; links, embeds,
// backlinks and new links all resolve through it with Obsidian's rules (`src/core/vault.mjs`).
const vscode = require('vscode');
const V = require('../core/vault.mjs');
const { isDir, rel } = require('./workspace.js');

// Dot folders and packages are not part of the vault.
const IX_EXCLUDE = '{**/node_modules/**,**/.*/**}';

/** @type {PromiseLike<import("../core/vault.mjs").VaultIndex> | null} */
let vaultIx = null;

/**
 * @returns {PromiseLike<import('../core/vault.mjs').VaultIndex>}
 */
const vaultIndex = () =>
  (vaultIx ??= vscode.workspace
    .findFiles('**/*', IX_EXCLUDE)
    .then(us => new V.VaultIndex(us.map(rel).filter(Boolean))));

/**
 * Run `f` on the index when it has been built.
 * @param {(ix: import('../core/vault.mjs').VaultIndex) => void} f
 * @returns {PromiseLike<void> | undefined}
 */
const indexed = f => vaultIx?.then(f);

/**
 * The watcher that keeps the index current when files appear or go (a folder counts for all its files).
 * @returns {import("vscode").Disposable[]}
 */
function watchIndex() {
  const files = vscode.workspace.createFileSystemWatcher('**/*', false, true, false);
  return [
    files,
    files.onDidCreate(async uri => {
      if (!vaultIx || rel(uri) == null) return;
      const found = (await isDir(uri))
        ? await vscode.workspace.findFiles(new vscode.RelativePattern(uri, '**/*'), IX_EXCLUDE)
        : [uri];
      indexed(ix => found.forEach(u => ix.add(rel(u))));
    }),
    files.onDidDelete(uri => {
      const p = rel(uri);
      if (p) indexed(ix => ix.remove(p));
    }),
  ];
}

module.exports = { indexed, vaultIndex, watchIndex };
