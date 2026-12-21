// The extension host side against a small fake of the vscode API: edit sync, echo suppression, link resolution.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { posix } from 'node:path';

const listeners = [], posted = [], opened = [], external = [], written = [], created = [], deleted = [], renamed = [];
const texts = {}, dirs = new Set();
let doc, files = [], answer, boardDoc = null;

const uri = p => ({ path: p, toString: () => 'file://' + p });
class Range { constructor(a, b, c, d) { Object.assign(this, { a, b, c, d }); } }
class WorkspaceEdit { constructor() { this.edits = []; } replace(u, r, t) { this.edits.push([r, t, u]); } }
const offset = (text, line, ch) => text.split('\n').slice(0, line).reduce((n, l) => n + l.length + 1, 0) + ch;

const vscode = {
  Range, WorkspaceEdit,
  Uri: { parse: s => s, joinPath: (b, ...p) => typeof b === 'string' ? [b, ...p].join('/') : uri(posix.join(b.path, ...p)) },
  EventEmitter: class { constructor() { this.event = () => {}; } fire() {} },
  TreeItem: class {},
  env: { openExternal: u => external.push(u) },
  window: { showInformationMessage: async (_m, _o, ...items) => answer ?? items[0], tabGroups: { activeTabGroup: {} } },
  commands: { executeCommand: (...a) => opened.push(a) },
  workspace: {
    workspaceFolders: [],
    onDidChangeTextDocument: f => { listeners.push(f); return { dispose() { listeners.splice(listeners.indexOf(f), 1); } }; },
    findFiles: async () => files,
    fs: {
      stat: async u => { if (dirs.has(u.path)) return { type: 2 }; if (!files.some(f => f.path === u.path)) throw new Error('ENOENT'); return { type: 1 }; },
      writeFile: async (u, data) => { written.push(u.path); texts[u.path] = Buffer.from(data || []).toString('utf8'); },
      readFile: async u => { if (!(u.path in texts)) throw new Error('ENOENT'); return Buffer.from(texts[u.path]); },
      createDirectory: async () => {},
    },
    // Like VS Code: all ranges refer to the text before the edit, inserted \n become the document EOL.
    openTextDocument: async u => (boardDoc && u.path === boardDoc.uri.path ? boardDoc : doc),
    applyEdit: async edit => {
      const d = boardDoc && edit.edits[0]?.[2]?.path === boardDoc.uri.path ? boardDoc : doc;
      const old = d.text;
      const parts = edit.edits.map(([r, t]) => [offset(old, r.a, r.b), offset(old, r.c, r.d), t.replace(/\n/g, d.eol)]);
      for (const [a, b, t] of parts.sort((x, y) => y[0] - x[0])) d.text = d.text.slice(0, a) + t + d.text.slice(b);
      listeners.forEach(f => f({ document: d, contentChanges: [1] }));
      return true;
    },
  },
};

const resolveName = Module._resolveFilename;
Module._resolveFilename = function (req, ...rest) { return req === 'vscode' ? 'vscode' : resolveName.call(this, req, ...rest); };
Module._cache.vscode = { id: 'vscode', filename: 'vscode', loaded: true, exports: vscode };
const require = createRequire(import.meta.url);
const ext = require('../src/host/extension.js');

const subs = [];
let provider;
vscode.window.registerCustomEditorProvider = (_id, p) => { provider = p; return {}; };
vscode.window.registerTreeDataProvider = () => ({});
vscode.window.tabGroups.onDidChangeTabs = () => ({});
vscode.workspace.createFileSystemWatcher = () => ({ onDidChange: () => ({}), onDidCreate: f => { created.push(f); return {}; }, onDidDelete: f => { deleted.push(f); return {}; } });
vscode.FileType = { File: 1, Directory: 2 };
const cmds = {};
vscode.commands.registerCommand = (id, f) => { cmds[id] = f; return {}; };
vscode.workspace.onDidChangeConfiguration = () => ({ dispose() {} });
vscode.workspace.onDidRenameFiles = f => { renamed.push(f); return {}; };
vscode.workspace.getConfiguration = () => ({ get: (_k, d) => d });
vscode.window.tabGroups.all = [];
// Hidden text: a diagnostics collection and the document events the hidden-text glue listens to.
const diags = new Map(), docEvents = {};
vscode.languages = { createDiagnosticCollection: () => ({ set: (u, d) => diags.set(u.path, d), delete: u => diags.delete(u.path), clear: () => diags.clear() }) };
vscode.Diagnostic = class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } };
vscode.DiagnosticSeverity = { Warning: 1 };
vscode.ProgressLocation = { Window: 10 };
vscode.window.withProgress = (_o, f) => f();
vscode.workspace.textDocuments = [];
for (const k of ['onDidOpenTextDocument', 'onDidSaveTextDocument', 'onDidDeleteFiles']) vscode.workspace[k] = f => { docEvents[k] = f; return {}; };
const memento = () => { const m = new Map(); return { get: (k, d) => m.has(k) ? m.get(k) : d, update: async (k, v) => { m.set(k, v); } }; };
ext.activate({ subscriptions: { push: (...a) => subs.push(...a) }, extensionUri: 'ext', workspaceState: memento(), globalState: memento() });

let receive;
const closers = [];
function open(text, eol) {
  doc = { text, eol, saves: 0, getText() { return this.text; }, save() { this.saves++; return Promise.resolve(true); }, uri: uri('/v/a.md') };
  posted.length = 0;
  const panel = {
    webview: { options: {}, cspSource: 'csp', asWebviewUri: u => 'webview:' + (u.path || u), postMessage: m => posted.push(m), onDidReceiveMessage: f => { receive = f; } },
    onDidDispose: f => { closers.push(f); },
  };
  provider.resolveCustomTextEditor(doc, panel);
}
const settle = () => new Promise(r => setTimeout(r, 10));

test('CRLF file: edits land at the right place, keep CRLF, and do not echo back', async () => {
  open('# A\r\n- [ ] one\r\n- [ ] two\r\n', '\r\n');
  receive({ type: 'ready' });
  assert.equal(posted[0].type, 'init');
  receive({ type: 'edit', changes: [{ from: { line: 2, ch: 3 }, to: { line: 2, ch: 4 }, insert: 'x' }] });
  receive({ type: 'edit', changes: [{ from: { line: 0, ch: 3 }, to: { line: 0, ch: 3 }, insert: '\nnew line' }] });
  await settle();
  assert.equal(doc.text, '# A\r\nnew line\r\n- [ ] one\r\n- [x] two\r\n');
  assert.equal(posted.filter(m => m.type === 'update').length, 0);
});

test('folded headings and the outline switch come back when the note opens again', async () => {
  open('# A\n## B\n', '\n');
  receive({ type: 'ready' });
  assert.deepEqual([posted[0].folds, posted[0].outline], [[], false]);
  receive({ type: 'folds', lines: [2] });
  receive({ type: 'outline', open: true });
  await settle();
  open('# A\n## B\n', '\n');
  receive({ type: 'ready' });
  assert.deepEqual([posted[0].folds, posted[0].outline], [[2], true]);
});

test('edits save the file by themselves, quick edits in one save', async () => {
  open('- [ ] one\n', '\n');
  receive({ type: 'edit', changes: [{ from: { line: 0, ch: 3 }, to: { line: 0, ch: 4 }, insert: 'x' }] });
  receive({ type: 'edit', changes: [{ from: { line: 0, ch: 3 }, to: { line: 0, ch: 4 }, insert: ' ' }] });
  await settle();
  assert.equal(doc.saves, 0);
  await new Promise(r => setTimeout(r, 400));
  assert.equal(doc.saves, 1);
});

test('outside changes (undo, Syncthing) are sent to the webview', () => {
  open('a\n', '\n');
  doc.text = 'b\n';
  listeners.forEach(f => f({ document: doc, contentChanges: [1] }));
  assert.deepEqual(posted.at(-1), { type: 'update', text: 'b\n', own: false });
  // An undo or redo in VS Code (reason set) is the user's own edit, not a change from outside.
  doc.text = 'a\n';
  listeners.forEach(f => f({ document: doc, contentChanges: [1], reason: 1 }));
  assert.deepEqual(posted.at(-1), { type: 'update', text: 'a\n', own: true });
});

test('links resolve to the exact name, shortest path first', async () => {
  open('', '\n');
  files = [uri('/v/09 Archive/x/Note.md'), uri('/v/My Note.md'), uri('/v/a/Note.md')];
  receive({ type: 'open', target: 'Note' });
  await settle();
  assert.equal(opened.at(-1)[1].path, '/v/a/Note.md');
});

test('only http, https and mailto links leave VS Code', async () => {
  open('', '\n');
  files = [];
  receive({ type: 'external', href: 'javascript:alert(1)' });
  receive({ type: 'external', href: 'command:workbench.action.terminal.new' });
  receive({ type: 'external', href: 'https://example.com' });
  await settle();
  assert.deepEqual(external, ['https://example.com']);
});

test('Notion-style image paths resolve next to the note, %20 decoded', async () => {
  open('', '\n');
  files = [uri('/v/a/2- Sign/image 1.png'), uri('/v/a/b/2- Sign/image 1.png')];
  doc.uri = uri('/v/a/note.md');
  receive({ type: 'resolve', name: '2-%20Sign/image%201.png' });
  await settle();
  assert.deepEqual(posted.at(-1), { type: 'resolved', name: '2-%20Sign/image%201.png', src: 'webview:/v/a/2- Sign/image 1.png' });
});

test('a link to a missing note creates it next to the note only after a yes', async () => {
  files = [];
  open('', '\n');
  answer = undefined;
  receive({ type: 'open', target: 'Brand New' });
  await settle();
  assert.deepEqual(written, ['/v/Brand New.md']);
  answer = 'Cancel';
  receive({ type: 'open', target: 'Other' });
  await settle();
  assert.deepEqual(written, ['/v/Brand New.md']);
  answer = undefined;
});

test('New note numbers Untitled like Obsidian and never overwrites', async () => {
  vscode.workspace.workspaceFolders = [{ uri: uri('/v') }];
  vscode.window.showInputBox = async () => 'Untitled';
  files = [uri('/v/Untitled.md'), uri('/v/Untitled 1.md')];
  written.length = 0; opened.length = 0;
  await cmds['gemd.newNote']();
  assert.deepEqual(written, ['/v/Untitled 2.md']);
  assert.equal(opened.at(-1)[1].path, '/v/Untitled 2.md');
});

test('vault prompt: Yes writes *.md and *.base into workspace settings only, asks once, Never is remembered', async () => {
  vscode.ConfigurationTarget = { Global: 1, Workspace: 2 };
  const writes = [], shown = [];
  let user = {}, ws = { '*.csv': 'csv.editor' };
  vscode.workspace.getConfiguration = () => ({
    get: (k, d) => k === 'editorAssociations' ? { ...user, ...ws } : d,
    inspect: () => ({ globalValue: user, workspaceValue: ws }),
    update: async (k, v, target) => { writes.push([k, v, target]); if (target === 2) ws = v; else user = v; },
  });
  vscode.window.showInformationMessage = async (m, _o, ...items) => { shown.push(m); return answer ?? items[0]; };
  vscode.window.tabGroups.all = [{ tabs: [{}] }];
  const textTab = { input: { uri: uri('/v/Home.md') } };
  const closed = [];
  vscode.window.tabGroups.activeTabGroup = { activeTab: textTab };
  vscode.window.tabGroups.close = async t => { closed.push(t); return true; };
  vscode.workspace.workspaceFolders = [{ uri: uri('/v') }];
  files = [uri('/v/.obsidian')];
  opened.length = 0;
  const run = async (ctx, a) => { answer = a; ext.activate(ctx); await settle(); answer = undefined; };
  const ctx = { subscriptions: { push() {} }, extensionUri: 'ext', workspaceState: memento(), globalState: memento() };

  await run(ctx);
  assert.deepEqual(writes, [['editorAssociations', { '*.csv': 'csv.editor', '*.md': 'gemd.markdown', '*.base': 'gemd.base' }, 2]]);
  assert.deepEqual(user, {});
  const [cmd, u, view] = opened.at(-1);
  assert.deepEqual([cmd, u.path, view], ['vscode.openWith', '/v/Home.md', 'gemd.markdown']);
  assert.deepEqual(closed, [textTab]); // the text tab is replaced, not left beside the Gemd tab

  ws = {};
  await run(ctx);
  assert.equal(shown.length, 1); // same workspace: asked already

  const other = { ...ctx, workspaceState: memento() };
  await run(other, 'Never');
  assert.equal(shown.length, 2);
  await run({ ...other, workspaceState: memento() });
  assert.equal(shown.length, 2); // Never holds in every workspace
  assert.equal(writes.length, 1);
});

test('hidden text: an opened note lists its hidden characters as warnings, the vault scan reports a count', async () => {
  const zw = String.fromCharCode(0x200B);
  docEvents.onDidOpenTextDocument({ uri: uri('/v/h.md'), getText: () => 'a' + zw + 'b' });
  assert.deepEqual(diags.get('/v/h.md').map(d => [d.message, d.severity, d.range.b, d.range.d]), [['Hidden character U+200B (zero width space)', 1, 1, 2]]);
  docEvents.onDidOpenTextDocument({ uri: uri('/v/plain.txt'), getText: () => zw });
  assert.equal(diags.has('/v/plain.txt'), false);
  const keep = [files, vscode.workspace.fs.readFile, vscode.window.showWarningMessage, vscode.window.showInformationMessage];
  files = [uri('/v/h.md'), uri('/v/clean.md')];
  vscode.workspace.fs.readFile = async u => new TextEncoder().encode(u.path === '/v/h.md' ? zw + zw : 'clean');
  const said = [];
  vscode.window.showWarningMessage = async m => { said.push(m); };
  vscode.window.showInformationMessage = async m => { said.push(m); };
  await cmds['gemd.scanHidden']();
  assert.deepEqual(said, ['Gemd: hidden text in 1 of 2 notes (1 place).']);
  assert.equal(diags.get('/v/clean.md').length, 0);
  [files, vscode.workspace.fs.readFile, vscode.window.showWarningMessage, vscode.window.showInformationMessage] = keep;
});

// The vault index: built once, then kept current by the watcher like VS Code would fire it.
const setFiles = async list => {
  const old = files;
  files = list.map(p => uri('/v/' + p));
  for (const u of old) if (!files.some(f => f.path === u.path)) deleted.forEach(f => f(u));
  for (const u of files) if (!old.some(f => f.path === u.path)) created.forEach(f => f(u));
  await settle();
};

test('links resolve like Obsidian: any case, the vault index follows new and deleted files', async () => {
  vscode.workspace.workspaceFolders = [{ uri: uri('/v') }];
  await setFiles(['Weather App.md', 'Projects/Idea.md', 'Notes/Idea.md', 'a.md']);
  open('', '\n');
  doc.uri = uri('/v/Projects/x.md');
  receive({ type: 'open', target: 'weather app' });
  await settle();
  assert.equal(opened.at(-1)[1].path, '/v/Weather App.md');
  receive({ type: 'open', target: 'Idea#Plan' });
  await settle();
  assert.equal(opened.at(-1)[1].path, '/v/Projects/Idea.md');
  await setFiles(['Weather App.md', 'Notes/Idea.md', 'Later.md']);
  receive({ type: 'open', target: 'idea' });
  receive({ type: 'open', target: 'LATER' });
  await settle();
  assert.deepEqual(opened.slice(-2).map(o => o[1].path), ['/v/Notes/Idea.md', '/v/Later.md']);
});

test('a new note from a link goes to the folder app.json names', async () => {
  texts['/v/.obsidian/app.json'] = '{"newFileLocation":"folder","newFileFolderPath":"Inbox"}';
  dirs.add('/v/Inbox');
  written.length = 0;
  open('', '\n');
  doc.uri = uri('/v/Projects/x.md');
  receive({ type: 'open', target: 'Fresh Idea' });
  await settle();
  assert.deepEqual(written, ['/v/Inbox/Fresh Idea.md']);
  delete texts['/v/.obsidian/app.json'];
});

test('link completion and pasted images write links the way app.json asks', async () => {
  texts['/v/.obsidian/app.json'] = '{"useMarkdownLinks":true,"newLinkFormat":"absolute","attachmentFolderPath":"assets"}';
  vscode.workspace.getWorkspaceFolder = () => ({ uri: uri('/v') });
  open('', '\n');
  doc.uri = uri('/v/Projects/x.md');
  receive({ type: 'ready' });
  receive({ type: 'paste', ext: 'png', data: 'AA==' });
  await settle();
  const names = posted.find(m => m.type === 'names');
  assert.deepEqual([names.markdown, names.names], [true, ['Inbox/Fresh Idea', 'Later', 'Notes/Idea', 'Weather App']]);
  const p = posted.find(m => m.type === 'pasted');
  assert.match(p.link, /^!\[\]\(assets\/Pasted%20image%20\d{14}\.png\)$/);
  texts['/v/.obsidian/app.json'] = '{"attachmentFolderPath":"../../tmp"}';
  written.length = 0;
  receive({ type: 'paste', ext: 'png', data: 'AA==' });
  await settle();
  assert.match(written[0], /^\/v\/Projects\/Pasted image \d{14}\.png$/); // a folder outside the vault is ignored
  delete texts['/v/.obsidian/app.json'];
});

test("Open Today's Daily Note makes the note from daily-notes.json with its template, then opens it", async () => {
  texts['/v/.obsidian/daily-notes.json'] = '{"folder":"Daily","format":"YYYY-MM-DD dddd","template":"Templates/Day"}';
  texts['/v/Templates/Day.md'] = '# {{title}}\n\n{{date:YYYY}}\n';
  dirs.add('/v/Daily');
  await setFiles(['Weather App.md', 'Templates/Day.md']);
  written.length = 0;
  await cmds['gemd.openToday']();
  const d = new Date(), name = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${d.toLocaleDateString('en-US', { weekday: 'long' })}`;
  assert.deepEqual(written, [`/v/Daily/${name}.md`]);
  assert.equal(texts[`/v/Daily/${name}.md`], `# ${name}\n\n${d.getFullYear()}\n`);
  assert.deepEqual(opened.at(-1).map(x => x.path || x), ['vscode.openWith', `/v/Daily/${name}.md`, 'gemd.markdown']);
  await setFiles(['Weather App.md', 'Templates/Day.md', `Daily/${name}.md`]);
  await cmds['gemd.openToday']();
  assert.equal(written.length, 1); // there already: just opens
  const warned = [];
  vscode.window.showWarningMessage = async m => { warned.push(m); };
  texts['/v/.obsidian/daily-notes.json'] = '{"folder":"Nope"}';
  await cmds['gemd.openToday']();
  texts['/v/.obsidian/daily-notes.json'] = '{"folder":"../outside"}';
  await cmds['gemd.openToday']();
  texts['/v/.obsidian/daily-notes.json'] = '{"format":"[../../]YYYY"}';
  await cmds['gemd.openToday']();
  assert.equal(written.length, 1); // a missing daily folder is an error, like Obsidian; a path out of the vault too
  assert.equal(warned.length, 3);
});

test("Open Today's Daily Note never makes a note in a dot folder, or fills it from one", async () => {
  const warned = [];
  vscode.window.showWarningMessage = async m => { warned.push(m); };
  for (const d of ['/v/Daily', '/v/.claude/commands']) dirs.add(d);
  texts['/v/.git/notes.md'] = 'private';
  written.length = 0;
  for (const daily of ['{"folder":".claude/commands"}', '{"format":"[.claude/]YYYY"}', '{"folder":"Daily","format":"[n]YYYY","template":".git/notes"}']) {
    texts['/v/.obsidian/daily-notes.json'] = daily;
    await cmds['gemd.openToday']();
  }
  assert.deepEqual(written, []);
  assert.equal(warned.length, 3);
});

test('Insert Template fills title, date and time and inserts at the cursor of the open note', async () => {
  texts['/v/.obsidian/templates.json'] = '{"folder":"Templates","dateFormat":"DD/MM"}';
  texts['/v/Templates/Day.md'] = '## {{title}} {{date}}';
  open('', '\n');
  vscode.window.tabGroups.activeTabGroup = { activeTab: { input: { uri: doc.uri } } };
  receive({ type: 'ready' });
  let offered;
  vscode.window.showQuickPick = async items => { offered = items.map(i => i.label); return items[0]; };
  await cmds['gemd.insertTemplate']();
  const d = new Date();
  assert.deepEqual(offered, ['Day']);
  assert.deepEqual(posted.find(m => m.type === 'insert'), { type: 'insert', text: `## a ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}` });
});

test('a rename rewrites only the link paths that pointed to the file', async () => {
  await setFiles(['Old Note.md', 'Notes/x.md', 'Other.md']);
  texts['/v/Notes/x.md'] = 'see [[old note#H|alias]] and [y](../Old%20Note.md)\n';
  texts['/v/Other.md'] = 'nothing here\n';
  texts['/v/New One.md'] = '# New\n';
  await setFiles(['New One.md', 'Notes/x.md', 'Other.md']);
  const applied = [];
  vscode.workspace.openTextDocument = async u => ({ getText: () => texts[u.path], positionAt: off => off, save: async () => true });
  const applyEdit = vscode.workspace.applyEdit;
  vscode.workspace.applyEdit = async e => { applied.push(...e.edits.map(([r, t]) => [r.a, r.b, t])); return true; };
  vscode.window.setStatusBarMessage = () => {};
  // The listeners of the latest activation: link updates and hidden text.
  renamed.slice(-2).forEach(f => f({ files: [{ oldUri: uri('/v/Old Note.md'), newUri: uri('/v/New One.md') }] }));
  await settle();
  vscode.workspace.applyEdit = applyEdit;
  const t = texts['/v/Notes/x.md'];
  assert.deepEqual(applied.map(([a, b, ins]) => [t.slice(a, b), ins]), [['old note', 'New One'], ['../Old%20Note.md', '../New%20One.md']]);
});

const BOARD = '---\n\nkanban-plugin: board\n\n---\n\n## To do\n\n- [ ] one\n- [ ] two\n\n## Done\n\n\n';

test('an embedded Kanban file is sent whole and flagged; a note embed is not', async () => {
  open('![[Project Board]]\n![[Plain]]\n', '\n');
  await setFiles(['Project Board.md', 'Plain.md']);
  texts['/v/Project Board.md'] = BOARD;
  texts['/v/Plain.md'] = '# Plain\nhello\n';
  receive({ type: 'embed', name: 'Project Board' });
  receive({ type: 'embed', name: 'Plain' });
  await settle();
  assert.deepEqual(posted.find(m => m.name === 'Project Board'), { type: 'embedded', name: 'Project Board', text: BOARD, board: true, base: false });
  assert.equal(posted.find(m => m.name === 'Plain').board, false);
  // `.md` in the link and a section: a section of a board is no board.
  receive({ type: 'embed', name: 'Project Board.md' });
  receive({ type: 'embed', name: 'Project Board#Done' });
  await settle();
  assert.equal(posted.find(m => m.name === 'Project Board.md').board, true);
  assert.equal(posted.find(m => m.name === 'Project Board#Done').board, false);
  closers.splice(0).forEach(f => f());
});

test('a note embed is sent again when the embedded note changes, a base embed comes as its raw text', async () => {
  open('![[Plain]]\n![[Shelf.base#View]]\n', '\n');
  await setFiles(['Plain.md', 'Shelf.base']);
  texts['/v/Plain.md'] = '# Plain\nhello\n';
  texts['/v/Shelf.base'] = 'views:\n  - type: table\n    name: View\n';
  receive({ type: 'embed', name: 'Plain' });
  receive({ type: 'embed', name: 'Shelf.base#View' });
  await settle();
  assert.deepEqual(posted.find(m => m.name === 'Shelf.base#View').base, true);
  assert.equal(posted.find(m => m.name === 'Shelf.base#View').text, texts['/v/Shelf.base']);
  posted.length = 0;
  texts['/v/Plain.md'] = '# Plain\nchanged\n';
  listeners.forEach(f => f({ document: { uri: uri('/v/Plain.md'), getText: () => texts['/v/Plain.md'] }, contentChanges: [1] }));
  await new Promise(r => setTimeout(r, 300));
  assert.equal(posted.find(m => m.name === 'Plain')?.text, '# Plain\nchanged');
  closers.splice(0).forEach(f => f());
});

test('an edit from an embedded board lands on the board file only, saves, and does not echo back', async () => {
  open('![[Project Board]]\n', '\n');
  await setFiles(['Project Board.md']);
  texts['/v/Project Board.md'] = BOARD;
  boardDoc = { text: BOARD, eol: '\n', saves: 0, getText() { return this.text; }, save() { this.saves++; return Promise.resolve(true); }, uri: uri('/v/Project Board.md') };
  vscode.workspace.openTextDocument = async () => boardDoc;
  vscode.workspace.textDocuments = [boardDoc];
  receive({ type: 'ready' });
  receive({ type: 'embed', name: 'Project Board' });
  await settle();
  posted.length = 0;
  receive({ type: 'boardEdit', name: 'Project Board', changes: [{ from: { line: 8, ch: 3 }, to: { line: 8, ch: 4 }, insert: 'x' }] });
  receive({ type: 'boardEdit', name: 'Unknown', changes: [{ from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 }, insert: 'NO' }] });
  await settle();
  assert.equal(boardDoc.text, BOARD.replace('- [ ] one', '- [x] one'));
  assert.equal(doc.text, '![[Project Board]]\n');
  assert.equal(posted.filter(m => m.type === 'embedded' || m.type === 'update').length, 0);
  await new Promise(r => setTimeout(r, 400));
  assert.equal(boardDoc.saves, 1);
  assert.equal(doc.saves, 0);
});

test('an outside change to the embedded board file updates the embed', async () => {
  boardDoc.text = BOARD.replace('two', 'three');
  posted.length = 0;
  listeners.forEach(f => f({ document: boardDoc, contentChanges: [1] }));
  await settle();
  assert.deepEqual(posted.at(-1), { type: 'embedded', name: 'Project Board', text: boardDoc.text, board: true });
  boardDoc = null;
  vscode.workspace.textDocuments = [];
});

test('swim lanes are kept per board in the workspace state, never in the file', async () => {
  open(BOARD, '\n');
  receive({ type: 'ready' });
  assert.equal(posted[0].swim, false);
  receive({ type: 'swimState', on: true });
  await settle();
  open(BOARD, '\n');
  receive({ type: 'ready' });
  assert.equal(posted[0].swim, true);
  assert.equal(doc.text, BOARD);
  receive({ type: 'swimState', on: false });
  await settle();
  open(BOARD, '\n');
  receive({ type: 'ready' });
  assert.equal(posted[0].swim, false);
});

test('activate registers the 2.0 commands of every feature side by side', () => {
  for (const id of ['gemd.openAt', 'gemd.linkMention', 'gemd.quickSearch', 'gemd.graph']) assert.equal(typeof cmds[id], 'function', id);
});
