// @ts-check
// Like Obsidian's "Automatically update internal links": a rename or move rewrites the links that meant the moved file.
// Only the link paths change.
const V = require('../core/vault.mjs');
const path = require('path');
const vscode = require('vscode');
const { abs, appConfig, isDir, readText, rel, vaultRoot } = require('./workspace.js');
const { vaultIndex } = require('./vaultIndex.js');

/**
 * After a rename or move (of a file or a folder), links that meant a moved file, and relative links inside a moved
 * note, are rewritten where they no longer find it.
 * @param {readonly { oldUri: import("vscode").Uri, newUri: import("vscode").Uri }[]} files
 * @returns {Promise<void>}
 */
async function updateLinks(files) {
  if (!vaultRoot()) return;
  const ix = await vaultIndex(),
    moved = new Map();
  for (const { oldUri, newUri } of files) {
    const a = rel(oldUri),
      b = rel(newUri);
    if (a == null || b == null || a === b) continue;
    if (!(await isDir(newUri))) {
      moved.set(a, b);
      continue;
    }
    // A folder: its files, whether the watcher has moved them in the index yet or not.
    const lo = a.toLowerCase() + '/',
      ln = b.toLowerCase() + '/';
    for (const p of ix.paths()) {
      if (p.toLowerCase().startsWith(lo)) moved.set(p, b + p.slice(a.length));
      else if (p.toLowerCase().startsWith(ln)) moved.set(a + p.slice(b.length), p);
    }
  }
  if (!moved.size) return;
  for (const [a, b] of moved) {
    ix.remove(a);
    ix.add(b);
  }
  const back = new Map([...moved].map(([a, b]) => [b, a]));
  const before = new V.VaultIndex([...ix.paths().filter(p => !back.has(p)), ...moved.keys()]);
  const names = [...moved.keys()].map(p => path.posix.basename(p).replace(/\.md$/i, '').toLowerCase());
  const { newLinkFormat: format } = await appConfig();
  const edit = new vscode.WorkspaceEdit(),
    docs = [];
  let links = 0;
  for (const p of ix.paths().filter(p => /\.md$/i.test(p))) {
    const u = abs(p);
    if (!back.has(p)) {
      let raw;
      try {
        raw = (await readText(u)).toLowerCase();
      } catch {
        continue;
      }
      if (!names.some(n => raw.includes(n) || raw.includes(encodeURI(n)))) continue;
    }
    const doc = await vscode.workspace.openTextDocument(u);
    const [, n, edits] = V.relink(doc.getText(), back.get(p) || p, p, before, ix, moved, { format });
    if (!n) continue;
    for (const e of edits) edit.replace(u, new vscode.Range(doc.positionAt(e.from), doc.positionAt(e.to)), e.insert);
    docs.push(doc);
    links += n;
  }
  if (!docs.length || !(await vscode.workspace.applyEdit(edit))) return;
  await Promise.all(docs.map(d => d.save()));
  vscode.window.setStatusBarMessage(
    `Gemd: updated ${links} link${links === 1 ? '' : 's'} in ${docs.length} file${docs.length === 1 ? '' : 's'}`,
    5000,
  );
}

module.exports = { updateLinks };
