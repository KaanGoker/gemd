const vscode = require('vscode');
const path = require('path');
const { splitLink, section } = require('./links.mjs');
const { isKanban } = require('./kanban.mjs');
const { withGemd, shouldAsk } = require('./onboard.mjs');
const hidden = require('./hiddenHost.js');
const { mcpSetup, setupDoc } = require('./mcp-setup.mjs');
const V = require('./vault.mjs');
const N = require('./navigate.mjs');
const nav = require('./navHost.js');
const demo = require('./demo.js');
const approvals = require('./approveHost.js');

const VIEW = 'gemd.markdown';
const EXCLUDE = '**/node_modules/**';

const activeUri = () => vscode.window.tabGroups.activeTabGroup.activeTab?.input?.uri;
const noteName = p => path.posix.basename(p).replace(/\.md$/i, '').toLowerCase();

// Next to the current note first (relative Markdown links, Notion exports), then Obsidian style:
// `[[name]]` or `[[folder/name]]` anywhere in the workspace, extension optional for notes, shortest path wins.
// shortcut: case-sensitive match on Linux, Obsidian is case-insensitive; upgrade if links miss.
async function resolve(link, from) {
  const src = from && rel(from);
  if (src != null) { const p = V.resolve(await vaultIndex(), link, src); return p ? abs(p) : undefined; }
  const file = link.split('#')[0].trim();
  if (!file) return undefined;
  const target = path.posix.extname(file) ? file : file + '.md';
  if (from) {
    const near = vscode.Uri.joinPath(from, '..', target);
    try { await vscode.workspace.fs.stat(near); return near; } catch { /* not next to it, search below */ }
  }
  const hits = await vscode.workspace.findFiles('**/' + target.replace(/[[\]{}*?]/g, '?'), EXCLUDE, 50);
  return hits.filter(u => u.path.endsWith('/' + target)).sort((a, b) => a.path.length - b.path.length)[0];
}

// One index of the vault's files, built once and kept current by the file watcher; links, embeds,
// backlinks and new links all resolve through it with Obsidian's rules (`src/vault.mjs`).
const IX_EXCLUDE = '{**/node_modules/**,**/.*/**}';
const vaultRoot = () => vscode.workspace.workspaceFolders?.[0]?.uri;
const rootPath = () => vaultRoot()?.path.replace(/\/$/, '');
const rel = uri => { const r = rootPath(); return r != null && uri?.path?.startsWith(r + '/') ? uri.path.slice(r.length + 1) : null; };
const abs = p => vscode.Uri.joinPath(vaultRoot(), p);
let vaultIx = null;
const vaultIndex = () => vaultIx ??= vscode.workspace.findFiles('**/*', IX_EXCLUDE).then(us => new V.VaultIndex(us.map(rel).filter(Boolean)));
const indexed = f => vaultIx?.then(f);
const readJson = async p => { try { return JSON.parse(await readText(abs(p))) || {}; } catch { return {}; } };
const appConfig = () => vaultRoot() ? readJson('.obsidian/app.json') : Promise.resolve({});
const isDir = async u => { try { return (await vscode.workspace.fs.stat(u)).type === vscode.FileType.Directory; } catch { return false; } };
const firstFolder = async list => { for (const f of list) if (!f || await isDir(abs(f))) return f; return ''; };

const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };

// Open notes by uri, so a link to `Note#Heading` can scroll there once its webview is ready.
const panels = new Map(), reveals = new Map();
function reveal(uri, sub, line) {
  const p = panels.get(uri.toString());
  if (p?.ready) p.panel.webview.postMessage({ type: 'reveal', sub, line });
  else reveals.set(uri.toString(), { sub, line });
}

// A note in Gemd, at a 0-based line (the line of a link, a heading or a board card) when one is given.
async function openAt(uri, line) {
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
  if (line != null) reveal(uri, undefined, line);
}

async function openLink(link, from) {
  const sub = splitLink(link)[1];
  if (!splitLink(link)[0]) return sub ? reveal(from, sub) : undefined;
  let uri = await resolve(link, from);
  if (!uri) {
    const file = link.split('#')[0].trim();
    if (!file || (path.posix.extname(file) && !file.endsWith('.md'))) return vscode.window.showInformationMessage(`No file found for ${link}`);
    // Like Obsidian, a link to a missing note creates it; here next to the current note, and only after a yes.
    const name = file.endsWith('.md') ? file : file + '.md';
    if ((await vscode.window.showInformationMessage(`Create ${name}?`, { modal: true }, 'Create')) !== 'Create') return;
    const src = rel(from);
    const target = src == null ? null : V.noteFromLink(file, await firstFolder(V.newNoteFolders(await appConfig(), src)), src);
    if (src != null && target == null) return vscode.window.showWarningMessage(`${link} points outside the vault.`);
    uri = src == null ? vscode.Uri.joinPath(from, '..', name) : abs(target);
    if (src != null) await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
    await vscode.workspace.fs.writeFile(uri, new Uint8Array());
    indexed(ix => ix.add(rel(uri)));
  }
  await vscode.commands.executeCommand(uri.path.endsWith('.md') ? 'vscode.openWith' : 'vscode.open', uri, ...(uri.path.endsWith('.md') ? [VIEW] : []));
  if (sub && uri.path.endsWith('.md')) reveal(uri, sub);
}

const readText = async uri => Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
const exists = async u => { try { await vscode.workspace.fs.stat(u); return true; } catch { return false; } };

// Like Obsidian: `Pasted image YYYYMMDDHHmmss.png` in the attachment folder of `.obsidian/app.json`, next to the note when none is set.
// Returns the file name and the embed to insert, written the way app.json asks (`newLinkFormat`, `useMarkdownLinks`).
async function pasteImage(note, ext, data) {
  if (!/^[a-z0-9]{2,5}$/.test(ext)) return null;
  const root = vscode.workspace.getWorkspaceFolder?.(note)?.uri;
  let dir = vscode.Uri.joinPath(note, '..'), app = {};
  if (root) {
    try {
      const a = (app = JSON.parse(await readText(vscode.Uri.joinPath(root, '.obsidian', 'app.json')))).attachmentFolderPath;
      // A folder that would leave the vault is ignored: the image goes next to the note.
      const t = a === '/' ? '' : a?.startsWith('./') && a.length > 2 ? V.inVault(path.posix.relative(root.path, dir.path) + '/' + a.slice(2)) : a && a !== './' ? V.inVault(a) : null;
      if (t != null) dir = vscode.Uri.joinPath(root, t);
    } catch { /* no app.json: next to the note */ }
  }
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  let name = `Pasted image ${stamp}.${ext}`;
  for (let i = 1; await exists(vscode.Uri.joinPath(dir, name)); i++) name = `Pasted image ${stamp} ${i}.${ext}`;
  await vscode.workspace.fs.createDirectory(dir);
  await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, name), Buffer.from(data, 'base64'));
  const file = rel(vscode.Uri.joinPath(dir, name)), src = rel(note);
  if (file == null || src == null) return { name, link: `![[${name}]]` };
  const ix = await vaultIndex();
  ix.add(file);
  return { name, link: V.makeLink(ix, file, src, { format: app.newLinkFormat, markdown: !!app.useMarkdownLinks, embed: true }) };
}

// Like Obsidian's "Automatically update internal links": after a rename or move (of a file or a folder), links that
// meant a moved file, and relative links inside a moved note, are rewritten where they no longer find it; only the link paths change.
async function updateLinks(files) {
  if (!vaultRoot()) return;
  const ix = await vaultIndex(), moved = new Map();
  for (const { oldUri, newUri } of files) {
    const a = rel(oldUri), b = rel(newUri);
    if (a == null || b == null || a === b) continue;
    if (!await isDir(newUri)) { moved.set(a, b); continue; }
    // A folder: its files, whether the watcher has moved them in the index yet or not.
    const lo = a.toLowerCase() + '/', ln = b.toLowerCase() + '/';
    for (const p of ix.paths()) {
      if (p.toLowerCase().startsWith(lo)) moved.set(p, b + p.slice(a.length));
      else if (p.toLowerCase().startsWith(ln)) moved.set(a + p.slice(b.length), p);
    }
  }
  if (!moved.size) return;
  for (const [a, b] of moved) { ix.remove(a); ix.add(b); }
  const back = new Map([...moved].map(([a, b]) => [b, a]));
  const before = new V.VaultIndex([...ix.paths().filter(p => !back.has(p)), ...moved.keys()]);
  const names = [...moved.keys()].map(p => path.posix.basename(p).replace(/\.md$/i, '').toLowerCase());
  const { newLinkFormat: format } = await appConfig();
  const edit = new vscode.WorkspaceEdit(), docs = [];
  let links = 0;
  for (const p of ix.paths().filter(p => /\.md$/i.test(p))) {
    const u = abs(p);
    if (!back.has(p)) {
      let raw;
      try { raw = (await readText(u)).toLowerCase(); } catch { continue; }
      if (!names.some(n => raw.includes(n) || raw.includes(encodeURI(n)))) continue;
    }
    const doc = await vscode.workspace.openTextDocument(u);
    const [, n, edits] = V.relink(doc.getText(), back.get(p) || p, p, before, ix, moved, { format });
    if (!n) continue;
    for (const e of edits) edit.replace(u, new vscode.Range(doc.positionAt(e.from), doc.positionAt(e.to)), e.insert);
    docs.push(doc);
    links += n;
  }
  if (!docs.length || !await vscode.workspace.applyEdit(edit)) return;
  await Promise.all(docs.map(d => d.save()));
  vscode.window.setStatusBarMessage(`Gemd: updated ${links} link${links === 1 ? '' : 's'} in ${docs.length} file${docs.length === 1 ? '' : 's'}`, 5000);
}

const fontSize = () => vscode.workspace.getConfiguration('gemd').get('fontSize', 16);
const BOARD = '---\n\nkanban-plugin: board\n\n---\n\n## To Do\n\n\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%\n';

// Like Obsidian: `Untitled.md`, `Untitled 1.md`, ... in `dir`; an existing note of that exact name just opens.
async function createNote(dir, name, body = '', number = false) {
  let uri = vscode.Uri.joinPath(dir, name + '.md');
  for (let i = 1; number && await exists(uri); i++) uri = vscode.Uri.joinPath(dir, `${name} ${i}.md`);
  if (!await exists(uri)) await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(body));
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
}

async function newNote(board) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const name = await vscode.window.showInputBox({ prompt: board ? 'Board name' : 'Note name', value: 'Untitled', valueSelection: [0, 8] });
  if (!name?.trim()) return;
  // Where app.json puts new notes: the vault root, the active note's folder, or a set folder.
  const folder = await firstFolder(V.newNoteFolders(await appConfig(), rel(activeUri()) || ''));
  await createNote(folder ? abs(folder) : root, name.trim().replace(/\.md$/i, ''), board ? BOARD : '', true);
}

// The core Daily notes plugin: today's note from `.obsidian/daily-notes.json` (folder, moment format, template), made when missing.
async function openToday() {
  if (!vaultRoot()) return vscode.window.showInformationMessage('Open a vault folder first.');
  const [daily, app] = await Promise.all([readJson('.obsidian/daily-notes.json'), appConfig()]);
  const now = new Date(), day = V.dailyNote(daily, app, now);
  if (!day) return vscode.window.showWarningMessage('The daily note settings in .obsidian/daily-notes.json point outside the vault.');
  const { folders, name, template } = day;
  const folder = await firstFolder(folders);
  if (folders.length === 1 && folder !== folders[0]) return vscode.window.showWarningMessage(`Daily notes folder "${daily.folder}" does not exist.`);
  const ix = await vaultIndex(), p = (folder ? folder + '/' : '') + name + '.md';
  const uri = abs(ix.get(p) || p);
  if (!await exists(uri)) {
    let body = '';
    if (template) {
      try { body = V.fillTemplate(await readText(abs(ix.get(template) || template)), { title: name }, {}, now); }
      catch { return vscode.window.showWarningMessage(`Daily note template "${template}" not found.`); }
    }
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(body));
    ix.add(p);
  }
  await vscode.commands.executeCommand('vscode.openWith', uri, VIEW);
}

// The core Templates plugin: pick a note in the template folder of `.obsidian/templates.json` and insert it at the cursor,
// with `{{title}}`, `{{date}}` and `{{time}}` filled in.
async function insertTemplate() {
  const target = activeUri();
  if (!vaultRoot() || !target || !/\.md$/i.test(target.path)) return vscode.window.showInformationMessage('Open a note in a vault first.');
  const cfg = await readJson('.obsidian/templates.json'), folder = V.inVault(cfg.folder);
  if (folder == null) return vscode.window.showWarningMessage('The template folder in .obsidian/templates.json is outside the vault.');
  if (!folder) return vscode.window.showInformationMessage('No template folder: set one in Obsidian under Templates, or in .obsidian/templates.json.');
  const ix = await vaultIndex(), lo = folder.toLowerCase() + '/';
  const items = ix.paths().filter(p => p.toLowerCase().startsWith(lo) && /\.md$/i.test(p)).sort()
    .map(p => ({ label: path.posix.basename(p, '.md'), description: path.posix.dirname(p.slice(lo.length)).replace(/^\.$/, ''), p }));
  if (!items.length) return vscode.window.showInformationMessage(`No templates in ${folder}.`);
  const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Insert template' });
  if (!pick) return;
  const text = V.fillTemplate(await readText(abs(pick.p)), { title: path.posix.basename(target.path, '.md') }, cfg);
  const entry = panels.get(target.toString()), ed = vscode.window.activeTextEditor;
  if (entry?.ready) entry.panel.webview.postMessage({ type: 'insert', text });
  else if (ed?.document.uri.toString() === target.toString()) await ed.edit(b => ed.selections.forEach(sel => b.replace(sel, text)));
}

// The empty-area page Obsidian shows when every tab is closed.
let home = null;
function showHome(ctx) {
  if (home) return home.reveal();
  home = vscode.window.createWebviewPanel('gemd.home', 'New tab', vscode.ViewColumn.Active, { enableScripts: true });
  home.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'tab.png');
  const btn = (cmd, label, key) => `<button data-cmd="${cmd}"><span>${label}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  home.webview.html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{height:100vh;margin:0;display:flex;align-items:center;justify-content:center;font:15px -apple-system,"Segoe UI",sans-serif;color:var(--vscode-foreground)}
div{display:flex;flex-direction:column;gap:10px;min-width:220px}
button{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:10px 16px;border-radius:22px;border:1px solid var(--vscode-panel-border,#8884);background:none;color:inherit;font:inherit;cursor:pointer}
button:hover{background:var(--vscode-list-hoverBackground)}kbd{font:12px var(--vscode-editor-font-family,monospace);padding:2px 6px;border-radius:4px;background:var(--vscode-keybindingLabel-background,#8882)}</style></head>
<body><div>${btn('gemd.newNote', 'New note', 'Ctrl + N')}${btn('gemd.newBoard', 'New board')}${btn('workbench.action.quickOpen', 'Go to file', 'Ctrl + P')}</div>
<script>const api=acquireVsCodeApi();document.onclick=e=>{const b=e.target.closest('button');if(b)api.postMessage(b.dataset.cmd)}</script></body></html>`;
  home.webview.onDidReceiveMessage(cmd => {
    if (['gemd.newNote', 'gemd.newBoard', 'workbench.action.quickOpen'].includes(cmd)) vscode.commands.executeCommand(cmd);
  });
  home.onDidDispose(() => { home = null; });
}
// VS Code has Ctrl+P for files but nothing for folders, and Ctrl+P hides what .gitignore lists.
// The picker opens at once and fills while the walk runs; package and build folders are skipped.
const SKIP = new Set(['node_modules', 'venv', '__pycache__', 'site-packages', 'dist', 'build']);
async function goToFolder() {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const qp = vscode.window.createQuickPick();
  qp.placeholder = 'Go to folder';
  qp.matchOnDescription = true;
  qp.busy = true;
  const items = [];
  let timer = null;
  const flush = () => { timer = null; qp.items = [...items]; };
  qp.onDidAccept(() => {
    const pick = qp.selectedItems[0];
    qp.hide();
    if (pick) vscode.commands.executeCommand('revealInExplorer', vscode.Uri.joinPath(root, pick.description));
  });
  let closed = false;
  qp.onDidHide(() => { closed = true; qp.dispose(); });
  qp.show();
  const walk = async (uri, rel) => {
    if (closed) return;
    let entries = [];
    try { entries = await vscode.workspace.fs.readDirectory(uri); } catch { return; }
    const dirs = entries.filter(([n, t]) => t === vscode.FileType.Directory && !n.startsWith('.') && !SKIP.has(n));
    for (const [n] of dirs) items.push({ label: n, description: rel + n });
    if (!timer) timer = setTimeout(flush, 150);
    await Promise.all(dirs.map(([n]) => walk(vscode.Uri.joinPath(uri, n), rel + n + '/')));
  };
  await walk(root, '');
  if (!closed) { clearTimeout(timer); flush(); qp.busy = false; }
}

const tabCount = () => vscode.window.tabGroups.all.reduce((n, g) => n + g.tabs.length, 0);

function html(webview, ext) {
  const res = p => webview.asWebviewUri(vscode.Uri.joinPath(ext, p));
  const csp = `default-src 'none'; img-src ${webview.cspSource} https: data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src ${webview.cspSource}; font-src ${webview.cspSource}`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<link rel="stylesheet" href="${res('media/katex/katex.min.css')}"><link rel="stylesheet" href="${res('media/style.css')}"></head>
<body><div id="bar" hidden></div><div id="root"></div><script src="${res('dist/webview.js')}"></script></body></html>`;
}

function provider(ctx) {
  return {
    resolveCustomTextEditor(doc, panel) {
      panel.webview.options = {
        enableScripts: true,
        localResourceRoots: [ctx.extensionUri, vscode.Uri.joinPath(doc.uri, '..'), ...(vscode.workspace.workspaceFolders || []).map(f => f.uri)],
      };
      panel.webview.html = html(panel.webview, ctx.extensionUri);
      const key = doc.uri.toString(), entry = { panel, ready: false };
      panels.set(key, entry);
      // `own`: an undo or redo of edits made in Gemd, which the review of outside changes leaves out.
      const post = (own = false) => panel.webview.postMessage({ type: 'update', text: doc.getText(), own });
      let pending = 0, queue = Promise.resolve(), saveTimer;
      // Boards embedded in this note (`![[Board]]`): link name to the board file; edits go to that file, never to this note.
      const boards = new Map(), boardSaves = new Map();
      let boardPending = 0;
      const boardText = async u => vscode.workspace.textDocuments.find(d => d.uri.toString() === u.toString())?.getText() ?? await readText(u);
      const sendBoard = async (u, except) => {
        let text;
        try { text = await boardText(u); } catch { return; }
        for (const [name, bu] of boards) if (name !== except && bu.toString() === u.toString()) panel.webview.postMessage({ type: 'embedded', name, text, board: true });
      };
      entry.board = u => { if (boardPending === 0 && [...boards.values()].some(b => b.toString() === u.toString())) sendBoard(u); };
      // Changes from elsewhere (undo, git, Syncthing, another editor) go to the webview; our own edits do not echo back.
      const sub = vscode.workspace.onDidChangeTextDocument(e => {
        if (e.document === doc && pending === 0 && e.contentChanges.length) post(e.reason !== undefined);
        else if (e.document !== doc && e.contentChanges.length) entry.board(e.document.uri);
      });
      // Save like Obsidian: a clean document is reloaded by VS Code when the file changes on disk; a dirty one is not.
      const save = () => { saveTimer = undefined; doc.save(); };
      const autosave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 300); };
      const cfg = vscode.workspace.onDidChangeConfiguration(e => {
        if (e.affectsConfiguration('gemd.fontSize')) panel.webview.postMessage({ type: 'font', fontSize: fontSize() });
        if (e.affectsConfiguration('gemd.hiddenText.warn')) panel.webview.postMessage({ type: 'hiddenText', on: hidden.on() });
      });
      panel.onDidDispose(() => { if (panels.get(key) === entry) panels.delete(key); sub.dispose(); cfg.dispose(); if (saveTimer) { clearTimeout(saveTimer); save(); } for (const b of boardSaves.values()) { clearTimeout(b.timer); b.d.save(); } });
      panel.webview.onDidReceiveMessage(m => {
        if (m.type === 'ready') {
          panel.webview.postMessage({
            type: 'init', text: doc.getText(), fontSize: fontSize(), title: path.posix.basename(doc.uri.path, '.md'),
            folds: ctx.workspaceState.get('gemd.folds', {})[doc.uri.toString()] || [], outline: ctx.globalState.get('gemd.outline', false),
            tasks: ctx.workspaceState.get('gemd.tasks', {})[doc.uri.toString()],
            swim: !!ctx.workspaceState.get('gemd.swim', {})[doc.uri.toString()],
            hiddenText: hidden.on(),
          });
          // Every note as `[[` would write it from here under app.json's link format; Markdown links when it asks for them.
          Promise.all([vaultIndex(), appConfig()]).then(([ix, app]) => panel.webview.postMessage({
            type: 'names', markdown: !!app.useMarkdownLinks,
            names: [...new Set(ix.paths().filter(p => /\.md$/i.test(p)).map(p => V.linkPath(ix, p, rel(doc.uri) || '', app.newLinkFormat)))].sort(),
          }));
          entry.ready = true;
          if (reveals.has(key)) { panel.webview.postMessage({ type: 'reveal', ...reveals.get(key) }); reveals.delete(key); }
        }
        else if (m.type === 'edit') {
          queue = queue.then(async () => {
            const edit = new vscode.WorkspaceEdit();
            for (const c of m.changes) edit.replace(doc.uri, new vscode.Range(c.from.line, c.from.ch, c.to.line, c.to.ch), c.insert);
            pending++;
            let ok = false;
            try { ok = await vscode.workspace.applyEdit(edit); } finally { pending--; }
            if (!ok) post(true); // resync the webview so it never drifts from the file
            else autosave();
          });
        } else if (m.type === 'folds') {
          // Folded heading lines per note, like Obsidian; the outline switch is one for all notes.
          const all = { ...ctx.workspaceState.get('gemd.folds', {}) }, key = doc.uri.toString();
          if (m.lines.length) all[key] = m.lines.map(Number); else delete all[key];
          ctx.workspaceState.update('gemd.folds', all);
        } else if (m.type === 'tasksState') {
          // Lists hidden or folded in the tasks view, per note, outside the file.
          const all = { ...ctx.workspaceState.get('gemd.tasks', {}) }, key = doc.uri.toString();
          const st = { hidden: (m.state?.hidden || []).map(String), folded: (m.state?.folded || []).map(String), shut: (m.state?.shut || []).map(String), side: m.state?.side !== false, groups: (m.state?.groups || []).map(String), gshut: (m.state?.gshut || []).map(String), sort: Object.fromEntries(Object.entries(m.state?.sort || {}).filter(([, v]) => ['soon', 'late', 'title'].includes(v))) };
          if (st.hidden.length || st.folded.length || st.shut.length || !st.side || st.groups.length || st.gshut.length || Object.keys(st.sort).length) all[key] = st; else delete all[key];
          ctx.workspaceState.update('gemd.tasks', all);
        } else if (m.type === 'swimState') {
          // Swim lanes on or off, per board, outside the file.
          const all = { ...ctx.workspaceState.get('gemd.swim', {}) }, key = doc.uri.toString();
          if (m.on) all[key] = true; else delete all[key];
          ctx.workspaceState.update('gemd.swim', all);
        } else if (m.type === 'boardEdit') {
          // An edit made in an embedded board: line/character edits on the board file, then saved like a note.
          const u = boards.get(String(m.name));
          if (!u) return;
          queue = queue.then(async () => {
            const edit = new vscode.WorkspaceEdit();
            for (const c of m.changes) edit.replace(u, new vscode.Range(c.from.line, c.from.ch, c.to.line, c.to.ch), c.insert);
            boardPending++;
            let ok = false, d;
            try { d = await vscode.workspace.openTextDocument(u); ok = await vscode.workspace.applyEdit(edit); } finally { boardPending--; }
            if (!ok || !d) return sendBoard(u);
            sendBoard(u, String(m.name)); // the same board under another link name
            const k = u.toString();
            clearTimeout(boardSaves.get(k)?.timer);
            boardSaves.set(k, { d, timer: setTimeout(() => { boardSaves.delete(k); d.save(); }, 300) });
          });
        } else if (m.type === 'outline') ctx.globalState.update('gemd.outline', !!m.open);
        else if (m.type === 'open') openLink(m.target, doc.uri);
        else if (m.type === 'warn') vscode.window.showWarningMessage(String(m.text));
        else if (m.type === 'copy') vscode.env.clipboard.writeText(String(m.text)).then(() => vscode.window.setStatusBarMessage('Link copied', 2000));
        else if (m.type === 'newNote') createNote(vscode.Uri.joinPath(doc.uri, '..'), String(m.name));
        else if (m.type === 'external') {
          const href = String(m.href);
          if (/^(https?|mailto):/i.test(href)) vscode.env.openExternal(vscode.Uri.parse(href));
          else if (!/^[a-z][\w+.-]*:/i.test(href)) openLink(decode(href), doc.uri);
        } else if (m.type === 'embed') {
          // `![[Note]]`, `![[Note#Heading]]`: the text to show, or null when the note or the part is missing.
          const name = String(m.name), [file, sub] = splitLink(name);
          (file ? resolve(file, doc.uri) : Promise.resolve(doc.uri)).then(async u => {
            let body = null, board = false;
            // A Kanban file embeds as a live board, whole; the host keeps which file it is for the edits that follow.
            if (u) try { const raw = await boardText(u); board = !sub && isKanban(raw.replace(/\r\n/g, '\n')); if (board) boards.set(name, u); body = board ? raw : section(raw, sub); } catch { /* unreadable: shown as missing */ }
            panel.webview.postMessage({ type: 'embedded', name, text: body, board });
          });
        } else if (m.type === 'paste') {
          pasteImage(doc.uri, String(m.ext), String(m.data)).then(r => r && panel.webview.postMessage({ type: 'pasted', ...r }),
            err => vscode.window.showWarningMessage(`Could not save the pasted image: ${err.message}`));
        } else if (m.type === 'resolve') {
          const src = String(m.name);
          if (/^https?:/i.test(src)) panel.webview.postMessage({ type: 'resolved', name: src, src });
          else resolve(decode(src), doc.uri).then(uri => panel.webview.postMessage({ type: 'resolved', name: src, src: uri ? panel.webview.asWebviewUri(uri).toString() : '' }));
        }
      });
    },
  };
}

// The entries of a group under the note each one sits in, notes in path order, entries in line order.
function byNote(items) {
  const by = new Map();
  for (const x of items) { const k = x.uri.toString(); if (!by.has(k)) by.set(k, { file: x.uri, items: [] }); by.get(k).items.push(x); }
  return [...by.values()].sort((a, b) => a.file.path.localeCompare(b.file.path)).map(g => (g.items.sort((a, b) => a.l.line - b.l.line || a.l.from - b.l.from), g));
}

class Backlinks {
  constructor() {
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    this.index = null;
    this.version = 0;
  }
  refresh() { clearTimeout(this.timer); this.timer = setTimeout(() => this.changed.fire(), 200); }
  // Per note: its links with the line they sit in, its search entries (title, headings, cards) and its text (for unlinked mentions).
  async read(uri) {
    try {
      const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
      const links = [], path = rel(uri);
      text.split('\n').forEach((line, i) => {
        for (const l of N.linkSpans(line)) if (l.path) links.push({ path: l.path, name: noteName(l.path), line: i, from: l.from, to: l.to, text: line });
      });
      this.index.set(uri.toString(), { uri, links, text: text.length < 400000 ? text : '', entries: path ? N.searchEntries(path, text) : [] });
    } catch {
      this.index.delete(uri.toString());
    }
    this.version++;
  }
  drop(uri) { this.index?.delete(uri.toString()); this.version++; }
  load() {
    return this.loading ??= (async () => {
      this.index = new Map();
      await Promise.all((await vscode.workspace.findFiles('**/*.md', EXCLUDE)).map(u => this.read(u)));
      return this.index;
    })();
  }
  // A link counts when it resolves to this note from its own note, like Obsidian; the name check only skips the rest fast.
  async linked(cur) {
    const name = noteName(cur.path), out = [], ix = await vaultIndex(), here = rel(cur);
    for (const { uri, links } of this.index.values()) {
      if (uri.toString() === cur.toString()) continue;
      for (const l of links) if (l.name === name && (here == null || V.resolve(ix, l.path, rel(uri) || '') === here)) out.push({ uri, l, kind: 'link' });
    }
    return out;
  }
  // Notes that say this note's title without linking to it (a note that already links here is left out, like Obsidian).
  async unlinked(cur, linked) {
    const here = rel(cur), title = path.posix.basename(cur.path, '.md'), out = [];
    if (here == null || title.trim().length < 3) return out;
    const has = new Set(linked.map(x => x.uri.toString())), probe = new RegExp(title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    for (const { uri, text } of this.index.values()) {
      if (!text || uri.toString() === cur.toString() || has.has(uri.toString()) || !probe.test(text)) continue;
      const lines = text.split('\n');
      for (const m of N.mentions(text, title)) out.push({ uri, kind: 'mention', m, title, target: here, l: { line: m.line, from: m.from, to: m.to, text: lines[m.line] } });
    }
    return out;
  }
  async getChildren(el) {
    const cur = activeUri();
    if (!cur || !cur.path.endsWith('.md')) return [];
    await this.load();
    if (!el) {
      const linked = await this.linked(cur);
      return [{ group: 'Linked mentions', items: linked, open: true }, { group: 'Unlinked mentions', lazy: () => this.unlinked(cur, linked) }];
    }
    if (el.group) { el.items ??= await el.lazy(); return byNote(el.items); }
    return el.file ? el.items : [];
  }
  getTreeItem(el) {
    if (el.group) {
      const item = new vscode.TreeItem(el.group, el.open ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed);
      if (el.items) item.description = String(el.items.length);
      return item;
    }
    if (el.file) {
      const item = new vscode.TreeItem(path.posix.basename(el.file.path, '.md'), vscode.TreeItemCollapsibleState.Expanded);
      item.description = String(el.items.length);
      item.tooltip = vscode.workspace.asRelativePath(el.file);
      item.resourceUri = el.file;
      item.iconPath = vscode.ThemeIcon.File;
      item.command = { command: 'gemd.openAt', title: 'Open', arguments: [el.file] };
      return item;
    }
    const { uri, l } = el, s = N.snippet(l.text, l.from, l.to, 64);
    const item = new vscode.TreeItem({ label: s.text, highlights: [s.hl] });
    item.tooltip = `${vscode.workspace.asRelativePath(uri)}:${l.line + 1}\n${l.text.trim()}`;
    item.command = { command: 'gemd.openAt', title: 'Open', arguments: [uri, l.line] };
    if (el.kind === 'mention') item.contextValue = 'gemd.unlinked';
    return item;
  }
}

// "Link it": the plain mention becomes a link with one range edit; the rest of the file is not touched.
async function linkMention(el) {
  if (!el?.m) return;
  const doc = await vscode.workspace.openTextDocument(el.uri);
  const line = el.m.line < doc.lineCount ? doc.lineAt(el.m.line).text : '';
  if (line.slice(el.m.from, el.m.to).toLowerCase() !== el.title.toLowerCase()) return vscode.window.showInformationMessage('That line changed, so nothing was linked.');
  const [ix, app] = await Promise.all([vaultIndex(), appConfig()]);
  const e = N.linkItEdit(ix, line, el.m, el.target, rel(el.uri) || '', { format: app.newLinkFormat, markdown: !!app.useMarkdownLinks });
  const edit = new vscode.WorkspaceEdit();
  edit.replace(el.uri, new vscode.Range(el.m.line, e.from, el.m.line, e.to), e.insert);
  if (await vscode.workspace.applyEdit(edit)) await doc.save();
}

let isVault = false;

// `*.md` opens in Gemd in this workspace only (never user settings), then the open note switches over.
async function useHere() {
  if (!vscode.workspace.workspaceFolders?.length) return vscode.window.showInformationMessage('Open a folder first.');
  const cfg = vscode.workspace.getConfiguration('workbench');
  await cfg.update('editorAssociations', withGemd(cfg.inspect('editorAssociations')?.workspaceValue, VIEW), vscode.ConfigurationTarget.Workspace);
  const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
  const input = tab?.input;
  if (!input?.uri || input.viewType || !/\.md$/i.test(input.uri.path)) return;
  await vscode.commands.executeCommand('vscode.openWith', input.uri, VIEW);
  // openWith adds a Gemd tab next to the text tab; the text tab goes unless it has unsaved edits.
  if (!tab.isDirty) await vscode.window.tabGroups.close(tab);
}

const YES = 'Yes, in this workspace';
async function askOnce(ctx) {
  const assoc = vscode.workspace.getConfiguration('workbench').get('editorAssociations');
  if (!shouldAsk({ vault: isVault, assoc, never: ctx.globalState.get('gemd.neverAsk'), asked: ctx.workspaceState.get('gemd.asked') })) return;
  await ctx.workspaceState.update('gemd.asked', true);
  const pick = await vscode.window.showInformationMessage('Open notes in this vault with Gemd?', {}, YES, 'Not now', 'Never');
  if (pick === YES) await useHere();
  else if (pick === 'Never') await ctx.globalState.update('gemd.neverAsk', true);
}

// MCP: agents get the vault tools of dist/mcp.js. VS Code agent mode finds the server through the provider API;
// older hosts and Cursor have no vscode.lm.registerMcpServerDefinitionProvider, so there the copy command is the way.
const mcpScript = ctx => vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'mcp.js').fsPath;
function registerMcp(ctx) {
  if (typeof vscode.lm?.registerMcpServerDefinitionProvider !== 'function' || typeof vscode.McpStdioServerDefinition !== 'function') return;
  const changed = new vscode.EventEmitter();
  ctx.subscriptions.push(changed, vscode.workspace.onDidChangeWorkspaceFolders(() => changed.fire()), vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('gemd.mcp.approveWrites')) changed.fire(); }), vscode.lm.registerMcpServerDefinitionProvider('gemd.vault', {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: () => (vscode.workspace.workspaceFolders || []).filter(f => f.uri.scheme === 'file').slice(0, 1).map(f =>
      // process.execPath is the editor's own Node.js; ELECTRON_RUN_AS_NODE makes the desktop binary act as plain node.
      new vscode.McpStdioServerDefinition('Gemd vault', process.execPath, [mcpScript(ctx), f.uri.fsPath, ...(vscode.workspace.getConfiguration('gemd').get('mcp.approveWrites', false) ? ['--approve'] : [])], { ELECTRON_RUN_AS_NODE: '1' }, ctx.extension?.packageJSON?.version)),
  }));
}

async function copyMcpSetup(ctx) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return vscode.window.showInformationMessage('Open your vault folder first.');
  const setup = mcpSetup(mcpScript(ctx), root.fsPath);
  if (setup.claude) await vscode.env.clipboard.writeText(setup.claude);
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ language: 'jsonc', content: setupDoc(setup) }));
  if (setup.claude) vscode.window.showInformationMessage('Gemd: the Claude Code command is on the clipboard. The Cursor setup is in the new tab.');
  else vscode.window.showWarningMessage('Gemd: the folder path has characters a shell would run, so no command was copied. The setup tab shows the paths.');
}

async function activate(ctx) {
  const backlinks = new Backlinks();
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.md');
  const files = vscode.workspace.createFileSystemWatcher('**/*', false, true, false);
  const boardFile = uri => { for (const p of panels.values()) p.board?.(uri); };
  const reindex = uri => { if (backlinks.index && !uri.path.includes('/node_modules/')) backlinks.read(uri).then(() => { backlinks.refresh(); navigation.graphChanged(); }); };
  const navigation = nav.register(ctx, { notes: backlinks, vaultIndex, rel, abs, activeUri, openAt });
  ctx.subscriptions.push(
    vscode.window.registerCustomEditorProvider(VIEW, provider(ctx), { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.registerTreeDataProvider('gemd.backlinks', backlinks),
    vscode.window.tabGroups.onDidChangeTabs(() => backlinks.refresh()),
    watcher,
    watcher.onDidChange(reindex),
    watcher.onDidChange(boardFile),
    watcher.onDidCreate(reindex),
    vscode.workspace.onDidRenameFiles(e => { if (isVault) updateLinks(e.files); }),
    watcher.onDidDelete(uri => { backlinks.drop(uri); backlinks.refresh(); navigation.graphChanged(); }),
    files,
    files.onDidCreate(async uri => {
      if (!vaultIx || rel(uri) == null) return;
      const found = await isDir(uri) ? await vscode.workspace.findFiles(new vscode.RelativePattern(uri, '**/*'), IX_EXCLUDE) : [uri];
      indexed(ix => found.forEach(u => ix.add(rel(u))));
    }),
    files.onDidDelete(uri => { const p = rel(uri); if (p) indexed(ix => ix.remove(p)); }),
    vscode.commands.registerCommand('gemd.openAt', openAt),
    vscode.commands.registerCommand('gemd.linkMention', linkMention),
    vscode.commands.registerCommand('gemd.openToday', openToday),
    vscode.commands.registerCommand('gemd.insertTemplate', insertTemplate),
    vscode.commands.registerCommand('gemd.open', uri => vscode.commands.executeCommand('vscode.openWith', uri || activeUri(), VIEW)),
    vscode.commands.registerCommand('gemd.newNote', () => newNote(false)),
    vscode.commands.registerCommand('gemd.newBoard', () => newNote(true)),
    vscode.commands.registerCommand('gemd.home', () => showHome(ctx)),
    vscode.commands.registerCommand('gemd.goToFolder', goToFolder),
    vscode.commands.registerCommand('gemd.useHere', useHere),
    vscode.commands.registerCommand('gemd.copyMcpConfig', () => copyMcpSetup(ctx)),
    // A note or board just opened from the page replaces it, like an Obsidian tab.
    vscode.window.tabGroups.onDidChangeTabs(e => {
      if (!isVault) return;
      if (home && e.opened.length && tabCount() > 1) home.dispose();
      else if (!home && e.closed.length && tabCount() === 0 && !e.closed.some(t => t.input?.viewType?.endsWith('gemd.home'))) showHome(ctx);
    }),
    // The webview applies Ctrl+B, I, K, / and E itself; this keeps VS Code from also running its own command for the key.
    vscode.commands.registerCommand('gemd.formatKey', () => {}),
    vscode.commands.registerCommand('gemd.openText', uri => vscode.commands.executeCommand('vscode.openWith', uri || activeUri(), 'default')),
  );
  try { approvals.register(ctx); } catch (err) { console.error('Gemd: approvals not watched', err); }
  try { registerMcp(ctx); } catch (err) { console.error('Gemd: MCP server not registered', err); }
  // Only an Obsidian vault gets Ctrl+N for notes and the New tab page.
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  try { if (root) { await vscode.workspace.fs.stat(vscode.Uri.joinPath(root, '.obsidian')); isVault = true; } } catch { /* not a vault */ }
  hidden.register(ctx);
  demo.register(ctx).catch(err => console.error('Gemd: what\'s new', err));
  vscode.commands.executeCommand('setContext', 'gemd.isVault', isVault);
  if (isVault && tabCount() === 0) showHome(ctx);
  askOnce(ctx).catch(err => vscode.window.showWarningMessage(`Gemd: ${err.message}`));
}

module.exports = { activate };
