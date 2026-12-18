// @ts-check
// VS Code has Ctrl+P for files but nothing for folders, and Ctrl+P hides what .gitignore lists.
const vscode = require('vscode');

// VS Code has Ctrl+P for files but nothing for folders, and Ctrl+P hides what .gitignore lists.
// The picker opens at once and fills while the walk runs; package and build folders are skipped.
const SKIP = new Set(['node_modules', 'venv', '__pycache__', 'site-packages', 'dist', 'build']);

/**
 * @returns {Promise<void>}
 */
async function goToFolder() {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const qp = vscode.window.createQuickPick();
  qp.placeholder = 'Go to folder';
  qp.matchOnDescription = true;
  qp.busy = true;
  const items = [];
  let timer = null;
  const flush = () => {
    timer = null;
    qp.items = [...items];
  };
  qp.onDidAccept(() => {
    const pick = qp.selectedItems[0];
    qp.hide();
    if (pick) vscode.commands.executeCommand('revealInExplorer', vscode.Uri.joinPath(root, pick.description));
  });
  let closed = false;
  qp.onDidHide(() => {
    closed = true;
    qp.dispose();
  });
  qp.show();
  const walk = async (uri, rel) => {
    if (closed) return;
    let entries = [];
    try {
      entries = await vscode.workspace.fs.readDirectory(uri);
    } catch {
      return;
    }
    const dirs = entries.filter(([n, t]) => t === vscode.FileType.Directory && !n.startsWith('.') && !SKIP.has(n));
    for (const [n] of dirs) items.push({ label: n, description: rel + n });
    if (!timer) timer = setTimeout(flush, 150);
    await Promise.all(dirs.map(([n]) => walk(vscode.Uri.joinPath(uri, n), rel + n + '/')));
  };
  await walk(root, '');
  if (!closed) {
    clearTimeout(timer);
    flush();
    qp.busy = false;
  }
}

module.exports = { goToFolder };
