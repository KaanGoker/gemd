// @ts-check
// The host side of the three navigation features: Search Vault, the graph panel and the unlinked mentions action.
const vscode = require('vscode');
const S = require('../core/search.mjs');
const { makeNonce, ownFiles, policy } = require('./csp.js');
const G = require('../core/graph.mjs');

/**
 * @typedef {object} NavigationHost The pieces of extension.js the navigation needs.
 * @property {import('./backlinks.js').Backlinks} notes The note index.
 * @property {() => PromiseLike<import('../core/vault.mjs').VaultIndex>} vaultIndex
 * @property {(uri: import("vscode").Uri) => string | null} rel
 * @property {(path: string) => import("vscode").Uri} abs
 * @property {() => import("vscode").Uri | undefined} activeUri
 * @property {(uri: import("vscode").Uri, line?: number) => Promise<void>} openAt Open a note at a line.
 */

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @param {NavigationHost} h
 * @returns {{ graphChanged(): void; }}
 */
function register(ctx, h) {
  let flat = null,
    flatAt = -1;
  const entries = async () => {
    const index = await h.notes.load();
    if (!flat || flatAt !== h.notes.version) {
      flat = [...index.values()].flatMap(f => f.entries || []);
      flatAt = h.notes.version;
    }
    return flat;
  };

  const ICON = { note: '$(file)', heading: '$(symbol-number)', card: '$(checklist)' };
  async function quickSearch() {
    const qp = vscode.window.createQuickPick();
    qp.placeholder = 'Search note titles, headings and board cards';
    qp.matchOnDescription = qp.matchOnDetail = false;
    qp.busy = true;
    let all = [],
      timer;
    const show = () => {
      const q = qp.value.trim();
      const list = q ? S.rank(all, q, 60) : all.filter(e => e.kind === 'note').slice(0, 60);
      qp.items = list.map(e => ({
        label: `${ICON[e.kind]} ${e.title}`,
        description: e.kind === 'card' ? `card in ${e.lane}` : e.kind,
        detail: e.path + (e.kind === 'note' ? '' : ':' + (e.line + 1)),
        alwaysShow: true,
        e,
      }));
    };
    qp.onDidChangeValue(() => {
      clearTimeout(timer);
      timer = setTimeout(show, all.length > 20000 ? 120 : 50);
    });
    qp.onDidAccept(() => {
      const e = /** @type {{ e?: SearchEntry } | undefined} */ (qp.selectedItems[0])?.e;
      qp.hide();
      if (e) h.openAt(h.abs(e.path), e.kind === 'note' ? undefined : e.line);
    });
    qp.onDidHide(() => {
      clearTimeout(timer);
      qp.dispose();
    });
    qp.show();
    all = await entries();
    qp.busy = false;
    show();
  }

  // The graph panel: one at a time, kept current when notes change and when another note comes to the front.
  let panel = null,
    lastCurrent = '';
  const currentNote = () => {
    const u = h.activeUri();
    const p = u && u.path.endsWith('.md') ? h.rel(u) : null;
    if (p) lastCurrent = p;
    return lastCurrent;
  };
  async function graphData() {
    const index = await h.notes.load(),
      ix = await h.vaultIndex();
    const files = [...index.values()]
      .map(f => ({ path: h.rel(f.uri), links: f.links.map(l => l.path) }))
      .filter(f => f.path);
    const g = G.buildGraph(files, ix);
    return { type: 'data', nodes: g.nodes, edges: g.edges, current: currentNote() };
  }
  const push = async () => {
    if (panel) panel.webview.postMessage(await graphData());
  };
  async function openGraph() {
    if (panel) return panel.reveal();
    currentNote();
    panel = vscode.window.createWebviewPanel('gemd.graph', 'Graph view', vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: ownFiles(ctx.extensionUri),
    });
    panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, 'media', 'tab.png');
    const w = panel.webview,
      nonce = makeNonce(),
      script = w.asWebviewUri(vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'graph.js'));
    w.html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy(nonce)}">
<style>html,body{height:100%;margin:0;overflow:hidden;background:var(--vscode-editor-background);color:var(--vscode-foreground);font:13px var(--vscode-font-family,sans-serif)}
#cv{position:absolute;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:none}
#bar{position:absolute;top:10px;left:10px;right:10px;display:flex;gap:14px;align-items:center;pointer-events:none}
#bar>*{pointer-events:auto}
#q{width:220px;padding:4px 8px;border-radius:4px;border:1px solid var(--vscode-input-border,var(--vscode-panel-border,#8886));background:var(--vscode-input-background);color:var(--vscode-input-foreground);font:inherit}
#q:focus{outline:1px solid var(--vscode-focusBorder)}
label{display:flex;gap:5px;align-items:center;cursor:pointer;user-select:none}
button{border:1px solid var(--vscode-button-border,transparent);background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground);border-radius:4px;padding:3px 10px;font:inherit;cursor:pointer}
#count{margin-left:auto;color:var(--vscode-descriptionForeground)}
#empty[hidden]{display:none}
#empty{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--vscode-descriptionForeground);pointer-events:none}</style></head>
<body><canvas id="cv"></canvas><div id="empty" hidden></div>
<div id="bar"><input id="q" type="search" placeholder="Search notes" aria-label="Search notes">
<label><input id="local" type="checkbox"> Local graph</label><label><input id="orphans" type="checkbox" checked> Orphans</label><button id="fit">Fit</button><span id="count"></span></div>
<script nonce="${nonce}" src="${script}"></script></body></html>`;
    w.onDidReceiveMessage(m => {
      if (m?.type === 'ready') push();
      else if (m?.type === 'open' && typeof m.id === 'string' && h.rel(h.abs(m.id)) === m.id) h.openAt(h.abs(m.id));
    });
    panel.onDidDispose(() => {
      panel = null;
    });
  }

  ctx.subscriptions.push(
    vscode.commands.registerCommand('gemd.quickSearch', quickSearch),
    vscode.commands.registerCommand('gemd.graph', openGraph),
    vscode.window.tabGroups.onDidChangeTabs(() => {
      const before = lastCurrent;
      if (panel && currentNote() !== before) panel.webview.postMessage({ type: 'current', id: lastCurrent });
    }),
  );
  let timer;
  return {
    graphChanged() {
      clearTimeout(timer);
      timer = setTimeout(push, 800);
    },
  };
}

module.exports = { register };
