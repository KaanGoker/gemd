// Obsidian's vault rules as plain functions on vault paths (`folder/Note.md`, `/` separated, no leading slash):
// link resolution, the text of new links, where new notes go, daily notes and templates.
// Resolution and link text follow Obsidian's own MetadataCache (getLinkpathDest, fileToLinktext, generateMarkdownLink).

import { codeLines } from './links.mjs';

const base = p => p.slice(p.lastIndexOf('/') + 1);
const dir = p => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
const hidden = p => p.split('/').some(s => s.startsWith('.'));
const isMd = p => p.endsWith('.md');
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } };


// A path from a link or an .obsidian setting as a vault path, or null when it would leave the vault:
// `.` and `..` resolved without going above the root, no drive letters, UNC paths or NUL. A leading `/` is the vault root, as in Obsidian.
export function inVault(p) {
  const s = String(p ?? '').replace(/\\/g, '/');
  if (/^[a-z]:/i.test(s) || s.startsWith('//') || s.includes('\0')) return null;
  const out = [];
  for (const part of s.split('/')) {
    if (part === '..') { if (!out.length) return null; out.pop(); }
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}

// Every file of the vault by lowercase path and by lowercase file name; dot folders are not part of a vault.
export class VaultIndex {
  constructor(paths = []) { this.files = new Map(); this.byName = new Map(); for (const p of paths) this.add(p); }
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
      if (list.length) this.byName.set(base(key), list); else this.byName.delete(base(key));
    }
  }
  get(p) { return this.files.get(String(p).toLowerCase()) || null; }
  paths() { return [...this.files.values()]; }
}

// Obsidian's getLinkpathDest: every file a link path can mean, best first.
// A unique name wins at once; else the exact vault path, else files under the source's folder, then the rest, shortest path first.
function dests(ix, link, source) {
  if (link === '') return source && ix.get(source) ? [ix.get(source)] : [];
  let o = link.toLowerCase(), a = base(o), s = null;
  if (a.includes('.')) s = ix.byName.get(a);
  if (!s) { o = (link + '.md').toLowerCase(); a = base(o); s = ix.byName.get(a); }
  if (!s) return [];
  if (a === o && s.length === 1) return s.slice();
  let l = dir(source).toLowerCase();
  if (o.startsWith('./') || o.startsWith('../')) {
    if (o.startsWith('./../')) o = o.slice(2);
    if (o.startsWith('./')) { if (l) l += '/'; o = l + o.slice(2); }
    else { while (o.startsWith('../')) { o = o.slice(3); l = dir(l); } if (l) l += '/'; o = l + o; }
    const hit = s.find(p => p.toLowerCase() === o);
    if (hit) return [hit];
  }
  if (o.startsWith('/')) o = o.slice(1);
  const exact = s.find(p => p.toLowerCase() === o);
  if (exact) return [exact];
  if (link.startsWith('/')) return [];
  const near = [], far = [], by = (x, y) => x.length - y.length;
  for (const p of s) { const lp = p.toLowerCase(); if (lp.endsWith(o)) (lp.startsWith(l) ? near : far).push(p); }
  return near.sort(by).concat(far.sort(by));
}

// The file `[[link]]` opens from `source`, or null. `Note#Heading`, `Note#^block` and `Note|alias` open `Note`.
export function resolve(ix, link, source = '') {
  let p = String(link).split('|')[0];
  const h = p.indexOf('#');
  if (h >= 0) p = p.slice(0, h);
  return dests(ix, p.trim(), source)[0] || null;
}

// Obsidian's fileToLinktext: the path part of a new link to `target` from `source` under `newLinkFormat`.
export function linkPath(ix, target, source, format = 'shortest', omitMd = true) {
  const r = isMd(target) && omitMd ? target.slice(0, -3) : target;
  if (format === 'absolute') return r;
  if (format === 'relative') {
    let up = '', a = dir(source);
    while (a !== '' && r.indexOf(a + '/') !== 0) { up = '../' + up; a = dir(a); }
    return r.indexOf(a + '/') === 0 ? up + r.slice(a.length + 1) : up + r;
  }
  const name = isMd(target) && omitMd ? base(target).slice(0, -3) : base(target);
  const c = dests(ix, name.split('#')[0], source);
  return c.length === 1 && c[0] === target ? name : r;
}

const encode = s => s.replace(/[\\\x00\x08\x0B\x0C\x0E-\x1F ]/g, encodeURIComponent);

// Obsidian's generateMarkdownLink: `[[path#sub|alias]]`, or `[Name](path.md#sub)` with `useMarkdownLinks`; `!` in front for an embed.
export function makeLink(ix, target, source, { format, markdown = false, sub = '', alias = '', embed = false } = {}) {
  let l = linkPath(ix, target, source, format, !markdown) + sub, out;
  if (target === source && sub) l = sub;
  if (markdown) out = `[${alias || (isMd(target) ? base(target).slice(0, -3) : '')}](${encode(l)})`;
  else {
    if (alias && alias.toLowerCase() === l.toLowerCase()) { l = alias; alias = ''; }
    out = alias ? `[[${l}|${alias}]]` : `[[${l}]]`;
  }
  return (embed ? '!' : '') + out;
}

// Every internal link in a text: wikilinks and embeds, and Markdown links that are not URLs.
// `path` is the file part (decoded for Markdown links), `from`/`to` the span of that part as written.
export function linkTargets(text) {
  const out = [];
  for (const m of text.matchAll(/!?\[\[([^[\]\n]+?)\]\]/g)) {
    const inner = m[1], pipe = inner.search(/\\?\|/), target = pipe < 0 ? inner : inner.slice(0, pipe), h = target.indexOf('#');
    const raw = h < 0 ? target : target.slice(0, h), from = m.index + m[0].indexOf('[[') + 2;
    out.push({ md: false, embed: m[0][0] === '!', path: raw.trim(), raw, from, to: from + raw.length, index: m.index });
  }
  for (const m of text.matchAll(/!?\[[^\]\n]*\]\(([^)\n]*)\)/g)) {
    let url = m[1], from = m.index + m[0].length - 1 - url.length;
    if (url.startsWith('<') && url.endsWith('>')) { url = url.slice(1, -1); from++; }
    if (/^[a-z][\w+.-]*:/i.test(url)) continue;
    const h = url.indexOf('#'), raw = h < 0 ? url : url.slice(0, h);
    if (out.some(w => !w.md && m.index >= w.index && m.index < w.to)) continue;
    out.push({ md: true, embed: m[0][0] === '!', path: decode(raw.trim()), raw, from, to: from + raw.length, index: m.index });
  }
  return out.sort((a, b) => a.from - b.from);
}

// Like Obsidian's link update on rename or move: links that meant a moved file (or that sit in a moved note)
// and no longer find it get a new path under `newLinkFormat`; each keeps its style, heading, block and alias.
// `moved` maps old vault paths to new ones. Returns [text, count, edits] with edits as {from, to, insert} offsets in `text`.
export function relink(text, srcOld, srcNew, before, after, moved, { format = 'shortest' } = {}) {
  let out = '', last = 0;
  const edits = [];
  // No rename inside fenced code: line start offsets of the code lines.
  const lines = text.split('\n'), code = codeLines(lines), starts = [];
  lines.reduce((at, l) => (starts.push(at), at + l.length + 1), 0);
  const inCode = at => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= at) lo = m; else hi = m - 1; } return code[lo]; };
  for (const l of linkTargets(text)) {
    if (l.from < last || !l.path || inCode(l.from)) continue;
    const was = resolve(before, l.path, srcOld);
    if (!was || (!moved.has(was) && srcOld === srcNew)) continue;
    const now = moved.get(was) || was;
    if (resolve(after, l.path, srcNew) === now) continue;
    const p = linkPath(after, now, srcNew, format, !l.md && !/\.md$/i.test(l.path)), insert = l.md ? encode(p) : p;
    out += text.slice(last, l.from) + insert;
    last = l.to;
    edits.push({ from: l.from, to: l.to, insert });
  }
  return [out + text.slice(last), edits.length, edits];
}

// Folders for a new note under `newFileLocation`, best first; the host takes the first that exists (`` is the root).
// A folder setting that leaves the vault is ignored.
export function newNoteFolders(app, source = '') {
  if (app.newFileLocation === 'folder') return [inVault(app.newFileFolderPath ?? '/'), ''].filter((f, i, a) => f != null && a.indexOf(f) === i);
  if (app.newFileLocation === 'current' && dir(source)) return [dir(source), ''];
  return [''];
}

// Where a click on a link to a missing note creates it: in `folder`, or at the link's own path from the vault root
// (`./` and `../` from the source's folder). Null when that would leave the vault.
export function noteFromLink(link, folder, source = '') {
  const p = link.replace(/\.md$/i, '') + '.md';
  if (/^\.\.?\//.test(p)) return inVault(dir(source) + '/' + p);
  return inVault(/[\\/]/.test(p) || !folder ? p : folder + '/' + p);
}

// moment.js formatting for the tokens Obsidian users write in daily note and template formats (English names).
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n, w = 2) => String(n).padStart(w, '0');
const ord = n => n + (Math.floor(n % 100 / 10) === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const dayOfYear = d => Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5) + 1;
// moment's weekOfYear: weeks start on `dow`, week 1 holds day `doy` of January (ISO 1/4, English locale 0/6).
const firstWeek = (y, dow, doy) => { const fwd = 7 + dow - doy; return -((7 + new Date(Date.UTC(y, 0, fwd)).getUTCDay() - dow) % 7) + fwd - 1; };
const weeksIn = (y, dow, doy) => ((leap(y) ? 366 : 365) - firstWeek(y, dow, doy) + firstWeek(y + 1, dow, doy)) / 7;
function week(d, dow, doy) {
  const y = d.getFullYear(), w = Math.floor((dayOfYear(d) - firstWeek(y, dow, doy) - 1) / 7) + 1;
  if (w < 1) return [w + weeksIn(y - 1, dow, doy), y - 1];
  if (w > weeksIn(y, dow, doy)) return [w - weeksIn(y, dow, doy), y + 1];
  return [w, y];
}
const zone = (d, sep) => { const z = -d.getTimezoneOffset(), a = Math.abs(z); return (z < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + sep + pad(a % 60); };
const TOKENS = /\[([^\]]*)\]|YYYY|YY|Y|Qo|Q|MMMM|MMM|MM|Mo|M|DDDD|DDDo|DDD|Do|DD|D|dddd|ddd|dd|do|d|E|e|GGGG|GG|gggg|gg|WW|Wo|W|ww|wo|w|HH|H|hh|h|kk|k|mm|m|ss|s|SSS|SS|S|A|a|X|x|ZZ|Z/g;

export function formatDate(d, fmt) {
  const iso = () => week(d, 1, 4), loc = () => week(d, 0, 6), h12 = d.getHours() % 12 || 12;
  const f = {
    YYYY: () => pad(d.getFullYear(), 4), YY: () => pad(d.getFullYear() % 100), Y: () => String(d.getFullYear()),
    Q: () => String(Math.floor(d.getMonth() / 3) + 1), Qo: () => ord(Math.floor(d.getMonth() / 3) + 1),
    MMMM: () => MONTHS[d.getMonth()], MMM: () => MONTHS[d.getMonth()].slice(0, 3), MM: () => pad(d.getMonth() + 1), Mo: () => ord(d.getMonth() + 1), M: () => String(d.getMonth() + 1),
    DDDD: () => pad(dayOfYear(d), 3), DDDo: () => ord(dayOfYear(d)), DDD: () => String(dayOfYear(d)), Do: () => ord(d.getDate()), DD: () => pad(d.getDate()), D: () => String(d.getDate()),
    dddd: () => DAYS[d.getDay()], ddd: () => DAYS[d.getDay()].slice(0, 3), dd: () => DAYS[d.getDay()].slice(0, 2), do: () => ord(d.getDay()), d: () => String(d.getDay()),
    E: () => String(d.getDay() || 7), e: () => String(d.getDay()),
    GGGG: () => pad(iso()[1], 4), GG: () => pad(iso()[1] % 100), gggg: () => pad(loc()[1], 4), gg: () => pad(loc()[1] % 100),
    WW: () => pad(iso()[0]), Wo: () => ord(iso()[0]), W: () => String(iso()[0]), ww: () => pad(loc()[0]), wo: () => ord(loc()[0]), w: () => String(loc()[0]),
    HH: () => pad(d.getHours()), H: () => String(d.getHours()), hh: () => pad(h12), h: () => String(h12), kk: () => pad(d.getHours() || 24), k: () => String(d.getHours() || 24),
    mm: () => pad(d.getMinutes()), m: () => String(d.getMinutes()), ss: () => pad(d.getSeconds()), s: () => String(d.getSeconds()),
    SSS: () => pad(d.getMilliseconds(), 3), SS: () => pad(Math.floor(d.getMilliseconds() / 10)), S: () => String(Math.floor(d.getMilliseconds() / 100)),
    A: () => d.getHours() < 12 ? 'AM' : 'PM', a: () => d.getHours() < 12 ? 'am' : 'pm',
    X: () => String(Math.floor(d.getTime() / 1000)), x: () => String(d.getTime()), ZZ: () => zone(d, ''), Z: () => zone(d, ':'),
  };
  return String(fmt).replace(TOKENS, (t, lit) => lit !== undefined ? lit : f[t]());
}

// The core Templates plugin: `{{title}}` (and any other var), then `{{date}}`, `{{time}}`, `{{date:FORMAT}}`, `{{time:FORMAT}}`.
export function fillTemplate(text, vars = {}, { dateFormat, timeFormat } = {}, now = new Date()) {
  for (const [k, v] of Object.entries(vars)) text = text.replace(new RegExp(`{{${k}}}`, 'gi'), () => v);
  return text.replace(/{{(date|time)(?::(.*?))?}}/gi, (_, kind, fmt) =>
    formatDate(now, fmt || (kind.toLowerCase() === 'date' ? dateFormat || 'YYYY-MM-DD' : timeFormat || 'HH:mm')));
}

// The core Daily notes plugin: the note's title from `format`, the folders to try (a set folder must exist), the template file.
// Null when the folder, the title or the template would point out of the vault.
export function dailyNote(daily = {}, app = {}, now = new Date()) {
  const name = formatDate(now, daily.format || 'YYYY-MM-DD').trim();
  const folder = daily.folder ? inVault(daily.folder) : '';
  let template = daily.template ? inVault(daily.template) : '';
  if (folder == null || template == null || inVault(name) !== name) return null;
  if (template && !/\.[^/.]+$/.test(template)) template += '.md';
  return { folders: folder ? [folder] : newNoteFolders(app, ''), name, template };
}
