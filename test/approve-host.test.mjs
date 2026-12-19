// The VS Code side of approval mode against a small fake of the vscode API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, existsSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const messages = [], commands = [], providers = [];
let picks = [];
const vscode = {
  Uri: { parse: s => { const i = s.indexOf(':'); return { scheme: s.slice(0, i), path: decodeURI(s.slice(i + 1)) }; } },
  workspace: { workspaceFolders: [], registerTextDocumentContentProvider: (scheme, p) => { providers.push([scheme, p]); return { dispose() {} }; } },
  window: { showInformationMessage: async (m, ...items) => { messages.push([m, items]); return picks.shift(); }, showQuickPick: async items => items[0] },
  commands: { executeCommand: async (...a) => { commands.push(a); } },
};
const resolveName = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'vscode' ? 'vscode' : resolveName.call(this, req, ...rest); };
Module._cache.vscode = { id: 'vscode', filename: 'vscode', loaded: true, exports: vscode };
const require = createRequire(import.meta.url);
const host = require('../src/host/approvals.js');
const { approvalsDir, proposal } = await import('../src/mcp/commit.mjs');
const { writeFileSync, mkdirSync } = await import('node:fs');

const base = mkdtempSync(join(tmpdir(), 'gemd-appr-host-'));
process.env.GEMD_APPROVALS_DIR = base;
const vaultDir = mkdtempSync(join(tmpdir(), 'gemd-vault-'));
vscode.workspace.workspaceFolders = [{ uri: { scheme: 'file', fsPath: vaultDir } }];

const drop = p => { const d = approvalsDir(vaultDir); mkdirSync(d, { recursive: true }); writeFileSync(join(d, p.id + '.json'), JSON.stringify(p)); return join(d, p.id + '.decision'); };
const sample = id => proposal([{ path: 'Notes/A.md', abs: '/x/A.md', before: 'one\ntwo\n', after: 'one\nTWO\n' }], 'replace_text', 60000, id);

test('a pending proposal shows a notification; Show diff opens a diff of virtual documents, then Approve writes the decision', async () => {
  const subs = [];
  const h = host.register({ subscriptions: { push: (...a) => subs.push(...a) } }, 100000);
  const decision = drop(sample('p1'));
  picks = ['Show diff', 'Approve'];
  h.check();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(messages[0][0], 'Agent wants to edit Notes/A.md: replace_text: +1 -1 lines');
  assert.deepEqual(messages[0][1], ['Show diff', 'Approve', 'Reject']);
  const [cmd, before, after, title] = commands[0];
  assert.equal(cmd, 'vscode.diff');
  const [, provider] = providers[0];
  assert.equal(provider.provideTextDocumentContent(before), 'one\ntwo\n');
  assert.equal(provider.provideTextDocumentContent(after), 'one\nTWO\n');
  assert.match(title, /Notes\/A\.md/);
  assert.equal(readFileSync(decision, 'utf8'), 'approve');
  // asked once only
  h.check();
  await new Promise(r => setTimeout(r, 10));
  assert.equal(messages.length, 2);
  subs[0].dispose();
});

test('Reject writes a reject decision; dismissing writes none; an expired proposal is not shown', async () => {
  const subs = [];
  const h = host.register({ subscriptions: { push: (...a) => subs.push(...a) } }, 100000);
  unlinkSync(join(approvalsDir(vaultDir), 'p1.json'));
  const d2 = drop(sample('p2')), d3 = drop(sample('p3'));
  const old = sample('p4'); old.created = Date.now() - 999999; const d4 = drop(old);
  picks = ['Reject', undefined];
  const n = messages.length;
  h.check();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(messages.length - n, 2);
  assert.equal(readFileSync(d2, 'utf8'), 'reject');
  assert.ok(!existsSync(d3));
  assert.ok(!existsSync(d4));
  subs[0].dispose();
});

test('no vault folder, no watching', () => {
  vscode.workspace.workspaceFolders = [];
  assert.equal(host.register({ subscriptions: { push() {} } }), null);
});

test('a proposal whose diff is cut is never shown, so it can never be approved', async () => {
  vscode.workspace.workspaceFolders = [{ uri: { scheme: 'file', fsPath: vaultDir } }];
  const subs = [], h = host.register({ subscriptions: { push: (...a) => subs.push(...a) } }, 100000);
  const decision = drop({ ...sample('cut1'), cut: true }), n = messages.length;
  for (const p of ['p2', 'p3', 'p4']) unlinkSync(join(approvalsDir(vaultDir), p + '.json'));
  picks = ['Approve'];
  h.check();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(messages.length, n);
  assert.ok(!existsSync(decision));
  subs[0].dispose();
});
