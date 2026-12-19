// @ts-check
// Obsidian's vault rules as plain functions on vault paths (`folder/Note.md`, `/` separated, no leading slash):
// link resolution, the text of new links, where new notes go.
// Resolution and link text follow Obsidian's own MetadataCache (getLinkpathDest, fileToLinktext, generateMarkdownLink).
import { codeAt } from './links.mjs';

const base = p => p.slice(p.lastIndexOf('/') + 1);

const dir = p => {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i);
};

const hidden = p => p.split('/').some(s => s.startsWith('.'));
const isMd = p => p.endsWith('.md');

const decode = s => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * A path from a link or an .obsidian setting as a vault path, or null when it would leave the vault:
 * `.` and `..` resolved without going above the root, no drive letters, UNC paths or NUL. A leading `/` is the vault
 * root, as in Obsidian.
 * @param {string} p
 * @returns {string}
 */
export function inVault(p) {
  const s = String(p ?? '').replace(/\\/g, '/');
  if (/^[a-z]:/i.test(s) || s.startsWith('//') || s.includes('\0')) return null;
  const out = [];
  for (const part of s.split('/')) {
    if (part === '..') {
      if (!out.length) return null;
      out.pop();
    } else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

// Every file of the vault by lowercase path and by lowercase file name; dot folders are not part of a vault.
export class VaultIndex {
  constructor(paths = []) {
    this.files = new Map();
    this.byName = new Map();
    for (const p of paths) this.add(p);
  }
  add(p) {
    if (!p || hidden(p) || this.files.has(p.toLowerCase())) return;
    const k = p.toLowerCase();
    this.files.set(k, p);
    const n = base(k);
    if (!this.byName.has(n)) this.byName.set(n, []);
    this.byName.get(n).push(p);
  }
  // A file, or a folder with everything in it.
  remove(p) {
    const k = p.toLowerCase();
    for (const [key, path] of this.files) {
      if (key !== k && !key.startsWith(k + '/')) continue;
      this.files.delete(key);
      const list = this.byName.get(base(key)).filter(x => x !== path);
      if (list.length) this.byName.set(base(key), list);
      else this.byName.delete(base(key));
    }
  }
  get(p) {
    return this.files.get(String(p).toLowerCase()) || null;
  }
  paths() {
    return [...this.files.values()];
  }
}

// Obsidian's getLinkpathDest: every file a link path can mean, best first.
// A unique name wins at once; else the exact vault path, else files under the source's folder, then the rest, shortest
// path first.
function dests(ix, link, source) {
  if (link === '') return source && ix.get(source) ? [ix.get(source)] : [];
  let o = link.toLowerCase(),
    a = base(o),
    s = null;
  if (a.includes('.')) s = ix.byName.get(a);
  if (!s) {
    o = (link + '.md').toLowerCase();
    a = base(o);
    s = ix.byName.get(a);
  }
  if (!s) return [];
  if (a === o && s.length === 1) return s.slice();
  let l = dir(source).toLowerCase();
  if (o.startsWith('./') || o.startsWith('../')) {
    if (o.startsWith('./../')) o = o.slice(2);
    if (o.startsWith('./')) {
      if (l) l += '/';
      o = l + o.slice(2);
    } else {
      while (o.startsWith('../')) {
        o = o.slice(3);
        l = dir(l);
      }
      if (l) l += '/';
      o = l + o;
    }
    const hit = s.find(p => p.toLowerCase() === o);
    if (hit) return [hit];
  }
  if (o.startsWith('/')) o = o.slice(1);
  const exact = s.find(p => p.toLowerCase() === o);
  if (exact) return [exact];
  if (link.startsWith('/')) return [];
  const near = [],
    far = [],
    by = (x, y) => x.length - y.length;
  for (const p of s) {
    const lp = p.toLowerCase();
    if (lp.endsWith(o)) (lp.startsWith(l) ? near : far).push(p);
  }
  return near.sort(by).concat(far.sort(by));
}

/**
 * The file `[[link]]` opens from `source`, or null. `Note#Heading`, `Note#^block` and `Note|alias` open `Note`.
 * @param {import("./vault.mjs").VaultIndex} ix
 * @param {string} link
 * @param {string} [source='']
 * @returns {string | null}
 */
export function resolve(ix, link, source = '') {
  let p = String(link).split('|')[0];
  const h = p.indexOf('#');
  if (h >= 0) p = p.slice(0, h);
  return dests(ix, p.trim(), source)[0] || null;
}

/**
 * Obsidian's fileToLinktext: the path part of a new link to `target` from `source` under `newLinkFormat`.
 * @param {import("./vault.mjs").VaultIndex} ix
 * @param {string} target
 * @param {string} source
 * @param {string} [format='shortest']
 * @param {boolean} [omitMd=true]
 * @returns {string}
 */
export function linkPath(ix, target, source, format = 'shortest', omitMd = true) {
  const r = isMd(target) && omitMd ? target.slice(0, -3) : target;
  if (format === 'absolute') return r;
  if (format === 'relative') {
    let up = '',
      a = dir(source);
    while (a !== '' && r.indexOf(a + '/') !== 0) {
      up = '../' + up;
      a = dir(a);
    }
    return r.indexOf(a + '/') === 0 ? up + r.slice(a.length + 1) : up + r;
  }
  const name = isMd(target) && omitMd ? base(target).slice(0, -3) : base(target);
  const c = dests(ix, name.split('#')[0], source);
  return c.length === 1 && c[0] === target ? name : r;
}

// Control characters are percent-encoded on purpose.
// eslint-disable-next-line no-control-regex
const encode = s => s.replace(/[\\\x00\x08\x0B\x0C\x0E-\x1F ]/g, encodeURIComponent);

/**
 * Obsidian's generateMarkdownLink: `[[path#sub|alias]]`, or `[Name](path.md#sub)` with `useMarkdownLinks`; `!` in front
 * for an embed.
 * @param {import("./vault.mjs").VaultIndex} ix
 * @param {string} target
 * @param {string} source
 * @param {{ format?: string, markdown?: boolean, sub?: string, alias?: string, embed?: boolean }} [options]
 * @returns {string}
 */
export function makeLink(ix, target, source, { format, markdown = false, sub = '', alias = '', embed = false } = {}) {
  let l = linkPath(ix, target, source, format, !markdown) + sub,
    out;
  if (target === source && sub) l = sub;
  if (markdown) out = `[${alias || (isMd(target) ? base(target).slice(0, -3) : '')}](${encode(l)})`;
  else {
    if (alias && alias.toLowerCase() === l.toLowerCase()) {
      l = alias;
      alias = '';
    }
    out = alias ? `[[${l}|${alias}]]` : `[[${l}]]`;
  }
  return (embed ? '!' : '') + out;
}

/**
 * Every internal link in a text: wikilinks and embeds, and Markdown links that are not URLs.
 * `path` is the file part (decoded for Markdown links), `from`/`to` the span of that part as written.
 * @param {string} text
 * @returns {LinkTarget[]}
 */
export function linkTargets(text) {
  /** @type {LinkTarget[]} */
  const out = [];
  for (const m of text.matchAll(/!?\[\[([^[\]\n]+?)\]\]/g)) {
    const inner = m[1],
      pipe = inner.search(/\\?\|/),
      target = pipe < 0 ? inner : inner.slice(0, pipe),
      h = target.indexOf('#');
    const raw = h < 0 ? target : target.slice(0, h),
      from = m.index + m[0].indexOf('[[') + 2;
    out.push({ md: false, embed: m[0][0] === '!', path: raw.trim(), raw, from, to: from + raw.length, index: m.index });
  }
  const wikis = out.length; // in order, so one pointer finds the wikilink around a Markdown link
  let w = 0;
  for (const m of text.matchAll(/!?\[[^[\]\n]*\]\(((?:[^)\n\]]|\](?!\())*)\)/g)) {
    let url = m[1],
      from = m.index + m[0].length - 1 - url.length;
    if (url.startsWith('<') && url.endsWith('>')) {
      url = url.slice(1, -1);
      from++;
    }
    if (/^[a-z][\w+.-]*:/i.test(url)) continue;
    const h = url.indexOf('#'),
      raw = h < 0 ? url : url.slice(0, h);
    while (w < wikis && out[w].to <= m.index) w++;
    if (w < wikis && out[w].index <= m.index) continue;
    out.push({
      md: true,
      embed: m[0][0] === '!',
      path: decode(raw.trim()),
      raw,
      from,
      to: from + raw.length,
      index: m.index,
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

/**
 * Like Obsidian's link update on rename or move: links that meant a moved file (or that sit in a moved note)
 * and no longer find it get a new path under `newLinkFormat`; each keeps its style, heading, block and alias.
 * `moved` maps old vault paths to new ones. Returns [text, count, edits] with edits as {from, to, insert} offsets in
 * `text`.
 * @param {string} text
 * @param {string} srcOld
 * @param {string} srcNew
 * @param {VaultIndex} before
 * @param {VaultIndex} after
 * @param {Map<string, string>} moved
 * @param {{ format?: string }} [options]
 * @returns {[string, number, Change[]]}
 */
export function relink(text, srcOld, srcNew, before, after, moved, { format = 'shortest' } = {}) {
  let out = '',
    last = 0;
  const edits = [];
  // No rename inside fenced code or inline code spans.
  const inCode = codeAt(text);
  for (const l of linkTargets(text)) {
    if (l.from < last || !l.path || inCode(l.from)) continue;
    const was = resolve(before, l.path, srcOld);
    if (!was || (!moved.has(was) && srcOld === srcNew)) continue;
    const now = moved.get(was) || was;
    if (resolve(after, l.path, srcNew) === now) continue;
    // A Markdown link written as a path from its note stays one, so it also works on GitHub and in other viewers.
    const asPath = l.md && inVault(`${dir(srcOld)}/${l.path}`) === was,
      p = linkPath(after, now, srcNew, asPath ? 'relative' : format, !l.md && !/\.md$/i.test(l.path)),
      insert = l.md ? encode(p) : p;
    out += text.slice(last, l.from) + insert;
    last = l.to;
    edits.push({ from: l.from, to: l.to, insert });
  }
  return [out + text.slice(last), edits.length, edits];
}

/**
 * Folders for a new note under `newFileLocation`, best first; the host takes the first that exists (`` is the root).
 * A folder setting that leaves the vault is ignored.
 * @param {{ newFileLocation?: string, newFileFolderPath?: string }} app
 * @param {string} [source='']
 * @returns {string[]}
 */
export function newNoteFolders(app, source = '') {
  if (app.newFileLocation === 'folder')
    return [inVault(app.newFileFolderPath ?? '/'), ''].filter((f, i, a) => f != null && a.indexOf(f) === i);
  if (app.newFileLocation === 'current' && dir(source)) return [dir(source), ''];
  return [''];
}

/**
 * Where a click on a link to a missing note creates it: in `folder`, or at the link's own path from the vault root
 * (`./` and `../` from the source's folder). Null when that would leave the vault.
 * @param {string} link
 * @param {string} folder
 * @param {string} [source='']
 * @returns {string}
 */
export function noteFromLink(link, folder, source = '') {
  const p = link.replace(/\.md$/i, '') + '.md';
  if (/^\.\.?\//.test(p)) return inVault(dir(source) + '/' + p);
  return inVault(/[\\/]/.test(p) || !folder ? p : folder + '/' + p);
}
