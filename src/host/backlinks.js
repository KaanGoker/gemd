// @ts-check
// The Backlinks view: linked and unlinked mentions of the open note, and "Link it" for an unlinked one.
const vscode = require('vscode');
const N = require('../core/navigate.mjs');
const S = require('../core/search.mjs');
const V = require('../core/vault.mjs');
const path = require('path');
const { EXCLUDE, activeUri, appConfig, noteName, rel } = require('./workspace.js');
const { vaultIndex } = require('./vaultIndex.js');

/**
 * A line of another note that links to the open note, or names it without a link.
 * @typedef {object} Hit
 * @property {import("vscode").Uri} uri The note the line is in.
 * @property {'link' | 'mention'} kind
 * @property {{ line: number, from: number, to: number, text: string }} l The span of the link or mention in its line.
 * @property {{ line: number, from: number, to: number }} [m] The mention, for kind `mention`.
 * @property {string} [title] The title that was found, for kind `mention`.
 * @property {string} [target] The vault path of the open note, for kind `mention`.
 */

// The entries of a group under the note each one sits in, notes in path order, entries in line order.
function byNote(items) {
  const by = new Map();
  for (const x of items) {
    const k = x.uri.toString();
    if (!by.has(k)) by.set(k, { file: x.uri, items: [] });
    by.get(k).items.push(x);
  }
  return [...by.values()]
    .sort((a, b) => a.file.path.localeCompare(b.file.path))
    .map(g => (g.items.sort((a, b) => a.l.line - b.l.line || a.l.from - b.l.from), g));
}

class Backlinks {
  constructor() {
    this.changed = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.changed.event;
    this.index = null;
    this.loading = null;
    this.version = 0;
  }
  refresh() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.changed.fire(), 200);
  }
  // Per note: its links with the line they sit in, its search entries (title, headings, cards) and its text (for
  // unlinked mentions).
  async read(uri) {
    try {
      const text = Buffer.from(await vscode.workspace.fs.readFile(uri)).toString('utf8');
      const links = [],
        path = rel(uri);
      text.split('\n').forEach((line, i) => {
        for (const l of N.linkSpans(line))
          if (l.path) links.push({ path: l.path, name: noteName(l.path), line: i, from: l.from, to: l.to, text: line });
      });
      this.index.set(uri.toString(), {
        uri,
        links,
        text: text.length < 400000 ? text : '',
        entries: path ? S.searchEntries(path, text) : [],
      });
    } catch {
      this.index.delete(uri.toString());
    }
    this.version++;
  }
  drop(uri) {
    this.index?.delete(uri.toString());
    this.version++;
  }
  load() {
    return (this.loading ??= (async () => {
      this.index = new Map();
      await Promise.all((await vscode.workspace.findFiles('**/*.md', EXCLUDE)).map(u => this.read(u)));
      return this.index;
    })());
  }
  // A link counts when it resolves to this note from its own note, like Obsidian; the name check only skips the rest
  // fast.
  async linked(cur) {
    const name = noteName(cur.path),
      out = [],
      ix = await vaultIndex(),
      here = rel(cur);
    for (const { uri, links } of this.index.values()) {
      if (uri.toString() === cur.toString()) continue;
      for (const l of links)
        if (l.name === name && (here == null || V.resolve(ix, l.path, rel(uri) || '') === here))
          out.push({ uri, l, kind: 'link' });
    }
    return out;
  }
  // Notes that say this note's title without linking to it (a note that already links here is left out, like Obsidian).
  async unlinked(cur, linked) {
    const here = rel(cur),
      title = path.posix.basename(cur.path, '.md'),
      out = [];
    if (here == null || title.trim().length < 3) return out;
    const has = new Set(linked.map(x => x.uri.toString())),
      probe = new RegExp(title.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    for (const { uri, text } of this.index.values()) {
      if (!text || uri.toString() === cur.toString() || has.has(uri.toString()) || !probe.test(text)) continue;
      const lines = text.split('\n');
      for (const m of N.mentions(text, title))
        out.push({
          uri,
          kind: 'mention',
          m,
          title,
          target: here,
          l: { line: m.line, from: m.from, to: m.to, text: lines[m.line] },
        });
    }
    return out;
  }
  async getChildren(el) {
    const cur = activeUri();
    if (!cur || !cur.path.endsWith('.md')) return [];
    await this.load();
    if (!el) {
      const linked = await this.linked(cur);
      return [
        { group: 'Linked mentions', items: linked, open: true },
        { group: 'Unlinked mentions', lazy: () => this.unlinked(cur, linked) },
      ];
    }
    if (el.group) {
      el.items ??= await el.lazy();
      return byNote(el.items);
    }
    return el.file ? el.items : [];
  }
  getTreeItem(el) {
    if (el.group) {
      const item = new vscode.TreeItem(
        el.group,
        el.open ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.Collapsed,
      );
      if (el.items) item.description = String(el.items.length);
      return item;
    }
    if (el.file) {
      const item = new vscode.TreeItem(
        path.posix.basename(el.file.path, '.md'),
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.description = String(el.items.length);
      item.tooltip = vscode.workspace.asRelativePath(el.file);
      item.resourceUri = el.file;
      item.iconPath = vscode.ThemeIcon.File;
      item.command = { command: 'gemd.openAt', title: 'Open', arguments: [el.file] };
      return item;
    }
    const { uri, l } = el,
      s = N.snippet(l.text, l.from, l.to, 64);
    const item = new vscode.TreeItem({ label: s.text, highlights: [/** @type {[number, number]} */ (s.hl)] });
    item.tooltip = `${vscode.workspace.asRelativePath(uri)}:${l.line + 1}\n${l.text.trim()}`;
    item.command = { command: 'gemd.openAt', title: 'Open', arguments: [uri, l.line] };
    if (el.kind === 'mention') item.contextValue = 'gemd.unlinked';
    return item;
  }
}

/**
 * "Link it": the plain mention becomes a link with one range edit; the rest of the file is not touched.
 * @param {Hit} el
 * @returns {Promise<unknown>}
 */
async function linkMention(el) {
  if (!el?.m) return;
  const doc = await vscode.workspace.openTextDocument(el.uri);
  const line = el.m.line < doc.lineCount ? doc.lineAt(el.m.line).text : '';
  if (line.slice(el.m.from, el.m.to).toLowerCase() !== el.title.toLowerCase())
    return vscode.window.showInformationMessage('That line changed, so nothing was linked.');
  const [ix, app] = await Promise.all([vaultIndex(), appConfig()]);
  const e = N.linkItEdit(ix, line, el.m, el.target, rel(el.uri) || '', {
    format: app.newLinkFormat,
    markdown: !!app.useMarkdownLinks,
  });
  const edit = new vscode.WorkspaceEdit();
  edit.replace(el.uri, new vscode.Range(el.m.line, e.from, el.m.line, e.to), e.insert);
  if (await vscode.workspace.applyEdit(edit)) await doc.save();
}

module.exports = { Backlinks, linkMention };
