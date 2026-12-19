// @ts-check
// VS Code side of the optional MCP approval mode: shows each pending agent edit of this vault
// (proposal files in ~/.gemd/approvals/<hash>/, see mcp-commit.mjs) and writes the person's decision.
const vscode = require('vscode');
const { plain } = require('./safeText.js');
const { approvalsDir, pending, decide } = require('../mcp/commit.mjs');

const SCHEME = 'gemd-approval';

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @param {number} [every=700]
 * @returns {{ check: () => void; dir: string; }}
 */
function register(ctx, every = 700) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root || root.scheme !== 'file') return null;
  const dir = approvalsDir(root.fsPath),
    docs = new Map(),
    asked = new Set();
  const uriOf = key => vscode.Uri.parse(`${SCHEME}:${encodeURI(key)}`);

  /** @param {Proposal} p */
  async function showDiff(p) {
    let c = p.changes[0];
    if (p.changes.length > 1) {
      const pick = await vscode.window.showQuickPick(
        p.changes.map(x => ({ label: x.path, description: x.op, c: x })),
        { placeHolder: 'Which file?' },
      );
      if (!pick) return;
      c = pick.c;
    }
    const n = p.changes.indexOf(c),
      key = side => `/${p.id}/${n}/${side}/${c.path}`;
    docs.set(key('before'), c.before);
    docs.set(key('after'), c.after);
    await vscode.commands.executeCommand(
      'vscode.diff',
      uriOf(key('before')),
      uriOf(key('after')),
      plain(`${c.path} (agent edit, ${c.op})`),
    );
  }

  /** @param {Proposal} p */
  async function ask(p) {
    const names = [...new Set(p.changes.map(c => c.path))],
      where = names.length === 1 ? names[0] : `${names[0]} and ${names.length - 1} more`;
    for (;;) {
      const pick = await vscode.window.showInformationMessage(
        plain(`Agent wants to edit ${where}: ${p.summary}`),
        'Show diff',
        'Approve',
        'Reject',
      );
      if (pick === 'Show diff') {
        await showDiff(p);
        continue;
      }
      if (pick) decide(dir, p.id, pick === 'Approve' ? 'approve' : 'reject');
      return pick || null;
    }
  }

  const check = () => {
    for (const p of pending(dir)) {
      if (asked.has(p.id) || p.created + p.timeoutMs < Date.now()) continue;
      asked.add(p.id);
      ask(p).catch(err => console.error('Gemd: approval', err));
    }
  };
  const timer = setInterval(check, every);
  timer.unref?.();
  ctx.subscriptions.push(
    { dispose: () => clearInterval(timer) },
    vscode.workspace.registerTextDocumentContentProvider(SCHEME, {
      provideTextDocumentContent: u => docs.get(u.path) ?? '',
    }),
  );
  return { check, dir };
}

module.exports = { register };
