// @ts-check
// A pasted image is saved like Obsidian does it: `Pasted image YYYYMMDDHHmmss.png` in the attachment folder.
const vscode = require('vscode');
const V = require('../core/vault.mjs');
const path = require('path');
const { exists, readText, rel } = require('./workspace.js');
const { vaultIndex } = require('./vaultIndex.js');

/**
 * Like Obsidian: `Pasted image YYYYMMDDHHmmss.png` in the attachment folder of `.obsidian/app.json`, next to the note
 * when none is set. Returns the file name and the embed to insert, written the way app.json asks (`newLinkFormat`,
 * `useMarkdownLinks`), or null for an extension that is not an image.
 * @param {import("vscode").Uri} note
 * @param {string} ext
 * @param {string} data the image, base64
 * @returns {Promise<{ name: string; link: string; } | null>}
 */
async function pasteImage(note, ext, data) {
  if (!/^(png|jpg|gif|webp|svg|bmp|avif|apng|tiff|heic|heif)$/.test(ext)) return null;
  const root = vscode.workspace.getWorkspaceFolder?.(note)?.uri;
  let dir = vscode.Uri.joinPath(note, '..'),
    app = {};
  if (root) {
    try {
      const a = (app = JSON.parse(await readText(vscode.Uri.joinPath(root, '.obsidian', 'app.json'))))
        .attachmentFolderPath;
      // A folder that would leave the vault is ignored: the image goes next to the note.
      const t =
        a === '/'
          ? ''
          : a?.startsWith('./') && a.length > 2
            ? V.inVault(path.posix.relative(root.path, dir.path) + '/' + a.slice(2))
            : a && a !== './'
              ? V.inVault(a)
              : null;
      if (t != null) dir = vscode.Uri.joinPath(root, t);
    } catch {
      /* no app.json: next to the note */
    }
  }
  const d = new Date(),
    p = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  let name = `Pasted image ${stamp}.${ext}`;
  for (let i = 1; await exists(vscode.Uri.joinPath(dir, name)); i++) name = `Pasted image ${stamp} ${i}.${ext}`;
  await vscode.workspace.fs.createDirectory(dir);
  await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, name), Buffer.from(data, 'base64'));
  const file = rel(vscode.Uri.joinPath(dir, name)),
    src = rel(note);
  if (file == null || src == null) return { name, link: `![[${name}]]` };
  const ix = await vaultIndex();
  ix.add(file);
  return {
    name,
    link: V.makeLink(ix, file, src, { format: app.newLinkFormat, markdown: !!app.useMarkdownLinks, embed: true }),
  };
}

module.exports = { pasteImage };
