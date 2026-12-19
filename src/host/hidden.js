// @ts-check
// Hidden text in the Problems panel: open notes on open, change and save, the whole workspace on `gemd.scanHidden`.
const vscode = require('vscode');
const { findHidden, hiddenMessage } = require('../core/hidden.mjs');

/**
 * @returns {boolean}
 */
const on = () => vscode.workspace.getConfiguration('gemd').get('hiddenText.warn', true);
const isNote = doc => /\.md$/i.test(doc.uri.path) && doc.uri.scheme !== 'git';

// VS Code shows 1,000 per file; more only costs time.
function diagnostics(text) {
  return findHidden(text).slice(0, 1000).map(f => {
    const d = new vscode.Diagnostic(
      new vscode.Range(f.line, f.ch, f.line, f.ch + f.len),
      hiddenMessage(f).slice(0, 1000),
      vscode.DiagnosticSeverity.Warning,
    );
    d.source = 'Gemd';
    d.code = 'hidden-text';
    return d;
  });
}

// Every .md in the workspace; open documents by their current text, the rest from disk (TextDecoder drops a leading
// BOM).
async function scan(col) {
  const files = await vscode.workspace.findFiles('**/*.md', '{**/node_modules/**,**/.git/**,**/.obsidian/**}');
  const open = new Map(vscode.workspace.textDocuments.map(d => [d.uri.toString(), d]));
  let spots = 0,
    notes = 0;
  for (let i = 0; i < files.length; i += 64) {
    await Promise.all(
      files.slice(i, i + 64).map(async u => {
        let text;
        try {
          text = open.get(u.toString())?.getText() ?? new TextDecoder().decode(await vscode.workspace.fs.readFile(u));
        } catch {
          return;
        }
        const d = diagnostics(text);
        col.set(u, d);
        if (d.length) {
          spots += d.length;
          notes++;
        }
      }),
    );
  }
  return { n: files.length, notes, spots };
}

async function scanCommand(col) {
  const { n, notes, spots } = await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Window, title: 'Gemd: scanning notes for hidden text' },
    () => scan(col),
  );
  const s = x => (x === 1 ? '' : 's');
  if (!spots) return vscode.window.showInformationMessage(`Gemd: no hidden text in ${n} note${s(n)}.`);
  const pick = await vscode.window.showWarningMessage(
    `Gemd: hidden text in ${notes} of ${n} note${s(n)} (${spots} place${s(spots)}).`,
    'Show Problems',
  );
  if (pick) vscode.commands.executeCommand('workbench.actions.view.problems');
}

/**
 * @param {import("vscode").ExtensionContext} ctx
 */
function register(ctx) {
  const col = vscode.languages.createDiagnosticCollection('gemd-hidden');
  const check = doc => {
    if (isNote(doc)) {
      if (on()) col.set(doc.uri, diagnostics(doc.getText()));
      else col.delete(doc.uri);
    }
  };
  const timers = new Map();
  const later = doc => {
    const key = doc.uri.toString();
    clearTimeout(timers.get(key));
    timers.set(
      key,
      setTimeout(() => {
        timers.delete(key);
        check(doc);
      }, 300),
    );
  };
  ctx.subscriptions.push(
    col,
    vscode.workspace.onDidOpenTextDocument(check),
    vscode.workspace.onDidChangeTextDocument(e => later(e.document)),
    vscode.workspace.onDidSaveTextDocument(check),
    vscode.workspace.onDidDeleteFiles(e => e.files.forEach(u => col.delete(u))),
    vscode.workspace.onDidRenameFiles(e => e.files.forEach(f => col.delete(f.oldUri))),
    vscode.workspace.onDidChangeConfiguration(e => {
      if (!e.affectsConfiguration('gemd.hiddenText.warn')) return;
      if (on()) vscode.workspace.textDocuments.forEach(check);
      else col.clear();
    }),
    vscode.commands.registerCommand('gemd.scanHidden', () => scanCommand(col)),
  );
  vscode.workspace.textDocuments.forEach(check);
}

module.exports = { diagnostics, register, on };
