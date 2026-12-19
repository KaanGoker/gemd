// The host's side of the trust boundary: notification text, webview policies, settings a vault may not weaken,
// messages from the webview, and what the manifest and the workflows promise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const uri = path => ({ scheme: 'file', path, fsPath: path, toString: () => 'file://' + path });
const said = [], trust = [], config = {}, written = [];
let provided = null, panel = null;
const off = { dispose() {} };
const vscode = {
  Uri: { joinPath: (b, ...p) => uri([b.path, ...p].join('/').replace(/\/[^/]+\/\.\.(?=\/|$)/g, '')), parse: s => s },
  Range: class {}, WorkspaceEdit: class { replace() {} },
  EventEmitter: class { constructor() { this.fs = []; this.event = f => { this.fs.push(f); return off; }; } fire() { this.fs.forEach(f => f()); } dispose() {} },
  ViewColumn: { Active: 1 },
  McpStdioServerDefinition: class { constructor(label, command, args) { Object.assign(this, { label, command, args }); } },
  lm: { registerMcpServerDefinitionProvider: (_id, p) => { provided = p; return off; } },
  commands: { executeCommand: async () => {}, registerCommand: () => off },
  env: {},
  window: {
    showInformationMessage: async m => { said.push(m); }, showWarningMessage: async m => { said.push(m); },
    tabGroups: { all: [], activeTabGroup: {}, onDidChangeTabs: () => off },
    createWebviewPanel: () => (panel = { webview: { cspSource: 'csp:', asWebviewUri: u => 'w:' + u.path, onDidReceiveMessage() {}, postMessage() {} }, onDidDispose() {} }),
  },
  workspace: {
    isTrusted: true, workspaceFolders: [{ uri: uri('/v') }], textDocuments: [],
    onDidGrantWorkspaceTrust: f => { trust.push(f); return off; },
    onDidChangeWorkspaceFolders: () => off, onDidChangeConfiguration: () => off, onDidChangeTextDocument: () => off,
    getConfiguration: () => ({ get: (k, d) => config[k]?.value ?? d, inspect: k => config[k] }),
    findFiles: async () => [], createFileSystemWatcher: () => ({}),
    fs: { stat: async () => { throw new Error('ENOENT'); }, readFile: async () => { throw new Error('ENOENT'); }, writeFile: async u => { written.push(u.path); }, createDirectory: async () => {} },
  },
};
const resolveName = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'vscode' ? 'vscode' : resolveName.call(this, req, ...rest); };
Module._cache.vscode = { id: 'vscode', filename: 'vscode', loaded: true, exports: vscode };
const require = createRequire(import.meta.url);
const host = n => require(`../src/host/${n}.js`);
const tick = () => new Promise(r => setTimeout(r, 10));
// What VS Code's notifications turn into a link (parseLinkedText).
const LINK = /\[([^\]]+)\]\(((?:https?:\/\/|command:|file:)[^)\s]+)(?: (["'])(.+?)(\3))?\)/i;
const EVIL = '[Open](command:workbench.action.terminal.sendSequence?%7B%22text%22%3A%22x%22%7D)';

test('untrusted text in a notification never makes a link, hides or reorders words', async () => {
  const { plain } = host('safeText');
  assert.match(EVIL, LINK);
  for (const s of [EVIL, `[a]${String.fromCharCode(0x200b)}(command:x)`, '[a]\n(command:x)', '[[a](command:x)](command:y)']) assert.doesNotMatch(plain(s), LINK);
  assert.equal(plain('a' + String.fromCharCode(0x202e) + 'b\nc'), 'a b c');
  assert.equal(plain('x'.repeat(1000)).length, 403);
  assert.equal(plain('Notes/A [1].md (old)'), 'Notes/A [1].md (old)');
  const { openLink } = host('openLinks');
  await openLink(EVIL + '.png', uri('/v/a.md'));
  await openLink('../../' + EVIL, uri('/v/a.md'));
  assert.ok(said.length >= 1);
  for (const m of said) assert.doesNotMatch(m, LINK);
});

test('every notification with a variable in it goes through plain()', () => {
  for (const f of ['openLinks', 'noteCommands', 'editorMessages', 'approvals', 'extension', 'bases/messages'])
    for (const m of readFileSync(new URL(`../src/host/${f}.js`, import.meta.url), 'utf8').matchAll(/show(?:Information|Warning|Error)Message\(\s*([^;]*?)[;]/g))
      if (/\$\{|String\(/.test(m[1])) assert.match(m[1], /plain\(/, f + ': ' + m[1]);
});

test('webview pages run one script, by nonce, and nothing from the vault', () => {
  const pages = [];
  const ctx = { extensionUri: uri('/ext'), subscriptions: [], workspaceState: { get: (_k, d) => d }, globalState: { get: (_k, d) => d } };
  const make = () => ({ webview: { cspSource: 'csp:', asWebviewUri: u => 'w:' + u.path, onDidReceiveMessage() {}, postMessage() {} }, onDidDispose() {} });
  const doc = { uri: uri('/v/a.md'), getText: () => '' };
  const run = () => {
    const a = make(), b = make();
    host('editorProvider').provider(ctx).resolveCustomTextEditor(doc, a);
    host('bases/editor').baseProvider(ctx).resolveCustomTextEditor(doc, b);
    pages.push(a.webview.html, b.webview.html);
    return a.webview;
  };
  const w = run();
  host('home').showHome(ctx);
  pages.push(panel.webview.html);
  for (const html of pages) {
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)[1], nonce = /'nonce-([^']+)'/.exec(csp)[1];
    assert.equal(/script-src ([^;]+)/.exec(csp)[1], `'nonce-${nonce}'`);
    assert.match(csp, /default-src 'none'.*base-uri 'none'.*form-action 'none'/);
    for (const s of html.matchAll(/<script([^>]*)>/g)) assert.ok(s[1].includes(`nonce="${nonce}"`));
    assert.ok(nonce.length >= 22);
  }
  assert.equal(new Set(pages.map(p => /nonce-([^']+)/.exec(p)[1])).size, pages.length);
  assert.ok(!w.options.localResourceRoots.some(u => u.path === '/ext'));
  assert.match(pages[0], /img-src csp: https: data:/);
  assert.doesNotMatch(pages[1], /https:/);
  vscode.workspace.isTrusted = false;
  run();
  assert.doesNotMatch(/img-src ([^;]+)/.exec(pages.at(-2))[1], /https:/);
  vscode.workspace.isTrusted = true;
});

test('MCP: none in an untrusted folder, and a vault cannot switch the approval off', () => {
  host('mcpServer').registerMcp({ subscriptions: { push() {} }, extensionUri: uri('/ext') });
  const args = () => provided.provideMcpServerDefinitions()[0]?.args.slice(2);
  assert.deepEqual(args(), []);
  config['mcp.approveWrites'] = { value: false, globalValue: true, workspaceValue: false };
  assert.deepEqual(args(), ['--approve']);
  config['mcp.approveWrites'] = { value: true, workspaceValue: true };
  assert.deepEqual(args(), ['--approve']);
  config['mcp.approveWrites'] = { value: false, globalValue: false };
  assert.deepEqual(args(), []);
  let fired = 0;
  provided.onDidChangeMcpServerDefinitions(() => fired++);
  vscode.workspace.isTrusted = false;
  assert.equal(args(), undefined);
  vscode.workspace.isTrusted = true;
  trust.forEach(f => f());
  assert.equal(fired, 1);
});

test('the host checks names and types the webview sends', async () => {
  const posted = [], page = { webview: { postMessage: m => posted.push(m), asWebviewUri: u => u } };
  const doc = { uri: uri('/v/a.md'), getText: () => 'text' };
  const handle = host('editorMessages').editorMessages({}, doc, page, {}, {}, {}, { handlers: {} });
  for (const m of [null, 5, {}, { type: '__proto__' }, { type: 'constructor' }]) assert.equal(handle(m), undefined);
  for (const name of ['../../x', 'a/b', 'a\\b', '']) await handle({ type: 'newNote', name });
  await handle({ type: 'paste', ext: 'sh', data: 'AA==' });
  await handle({ type: 'paste', ext: 'md', data: 'AA==' });
  await tick();
  assert.deepEqual(written, []);
});

test('one edit that fails does not block the edits after it', async () => {
  const posted = [], sync = host('noteSync').noteSync({ uri: uri('/v/a.md'), getText: () => 'T', save() {} }, { webview: { postMessage: m => posted.push(m) } }, () => {});
  let ran = false;
  const err = console.error;
  console.error = () => {};
  sync.applyEdits(null);
  sync.enqueue(async () => { ran = true; });
  await tick();
  console.error = err;
  assert.ok(ran);
  assert.deepEqual(posted, [{ type: 'update', text: 'T', own: true }]);
});

test('a folder that only carries the demo marker is not the demo vault', () => {
  const { isDemoCopy } = host('demo');
  const ctx = { globalStorageUri: uri('/home/u/Global') };
  assert.ok(isDemoCopy(ctx, uri('/home/u/Global/demo-vault')));
  assert.ok(!isDemoCopy(ctx, uri('/v')));
  assert.ok(!isDemoCopy(ctx, undefined));
});

test('hidden text: a note full of marks gives a bounded list of short warnings', () => {
  const { diagnostics } = host('hidden');
  vscode.Diagnostic = class { constructor(r, m) { this.message = m; } };
  vscode.DiagnosticSeverity = { Warning: 1 };
  const zw = String.fromCharCode(0x200b), tags = [...'x'.repeat(9000)].map(c => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('');
  assert.equal(diagnostics((zw + 'a').repeat(5000)).length, 1000);
  assert.ok(diagnostics(tags)[0].message.length < 1100);
});

test('package.json says what an untrusted folder gets, and the vault settings that could weaken Gemd are restricted', () => {
  const p = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')), c = p.capabilities;
  assert.equal(c.untrustedWorkspaces.supported, 'limited');
  assert.deepEqual(c.untrustedWorkspaces.restrictedConfigurations, ['gemd.mcp.approveWrites', 'gemd.hiddenText.warn']);
  assert.equal(c.virtualWorkspaces.supported, 'limited');
});

test('workflows: actions pinned by commit, store tokens only in the step that uses them', () => {
  for (const f of ['ci', 'release']) {
    const y = readFileSync(new URL(`../.github/workflows/${f}.yml`, import.meta.url), 'utf8');
    for (const m of y.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/);
    assert.equal((y.match(/uses: actions\/checkout/g) || []).length, (y.match(/persist-credentials: false/g) || []).length);
    const head = y.slice(0, y.indexOf('steps:'));
    assert.doesNotMatch(head, /secrets\.\w+ \}\}|github\.token/);
  }
});
