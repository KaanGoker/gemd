// @ts-check
// Which files a Base cell may write: only a note the view just returned, a `.md` file, and inside the vault after
// symlinks are followed (the same rule as the MCP tools). Nothing here needs VS Code, so it is tested on its own.
const { locate } = require('../../mcp/files.mjs');

/**
 * @param {unknown} path vault-relative path the webview sent
 * @param {Set<string>} allowed paths of the notes the current views returned
 * @param {string | null} root the vault folder on disk, null when the workspace is not on a disk
 * @returns {string} the path, checked
 */
function checkNotePath(path, allowed, root) {
  if (typeof path !== 'string' || !allowed.has(path)) throw new Error('That note is not part of this base.');
  if (!/\.md$/i.test(path)) throw new Error(`${path} is not a Markdown note.`);
  if (path.startsWith('/') || path.includes('\\') || /^[A-Za-z]:/.test(path) || path.split('/').includes('..'))
    throw new Error(`${path} is outside the vault.`);
  if (root) locate(root, path);
  return path;
}

module.exports = { checkNotePath };
