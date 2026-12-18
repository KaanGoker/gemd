// @ts-check
// Note properties (front matter): read them and set one, touching only that line.
import * as K from '../core/kanban.mjs';
import { fail } from './files.mjs';
import { open, save } from './doc.mjs';

// ---- properties ----

function frontMatter(doc) {
  if (doc.ls[0] === undefined || doc.ls[0].trimEnd() !== '---') return null;
  for (let i = 1; i < doc.ls.length; i++) if (/^(---|\.\.\.)\s*$/.test(doc.ls[i])) return { end: i };
  fail('The note starts with --- but the front matter has no closing --- line. Fix that first (read_note shows it).');
}

const KEY = /^([A-Za-z0-9_][^:#]*?)\s*:(\s.*|)$/;

// Top-level keys of the front matter: { key, start, end (exclusive line), inline, rest (lines below) }.
function entries(doc, fm) {
  const out = [];
  for (let i = 1; i < fm.end; i++) {
    const m = KEY.exec(doc.ls[i]);
    if (!m) continue;
    let e = i + 1;
    while (e < fm.end && !KEY.exec(doc.ls[e]) && !doc.ls[e].startsWith('#')) e++;
    while (e > i + 1 && doc.ls[e - 1].trim() === '') e--;
    out.push({ key: m[1], start: i, end: e, inline: m[2].trim(), rest: doc.ls.slice(i + 1, e) });
    i = e - 1;
  }
  return out;
}

const dropComment = s => {
  const q = s[0];
  if (q === '"' || q === "'") {
    let i = 1;
    while (i < s.length && (s[i] !== q || (q === '"' && s[i - 1] === '\\'))) i++;
    return s.slice(0, i + 1) + s.slice(i + 1).replace(/\s+#.*$/, '');
  }
  return s.replace(/\s+#.*$/, '');
};

function scalar(s) {
  s = s.trim();
  if (/^"/.test(s) && /"$/.test(s) && s.length > 1) {
    try {
      return JSON.parse(s);
    } catch {
      return s.slice(1, -1);
    }
  }
  if (/^'/.test(s) && /'$/.test(s) && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
  if (s === '' || s === '~' || /^null$/i.test(s)) return null;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function splitFlow(s) {
  const out = [];
  let cur = '',
    q = '';
  for (const c of s) {
    if (q) {
      cur += c;
      if (c === q) q = '';
    } else if (c === '"' || c === "'") {
      q = c;
      cur += c;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim() || out.length) out.push(cur);
  return out;
}

function valueOf(e) {
  const inline = dropComment(e.inline);
  if (inline.startsWith('[') && inline.endsWith(']')) return splitFlow(inline.slice(1, -1)).map(scalar);
  if (!inline && e.rest.length && e.rest.every(l => /^\s*- /.test(l) || !l.trim()))
    return e.rest.filter(l => l.trim()).map(l => scalar(dropComment(l.replace(/^\s*- /, ''))));
  if (!inline && !e.rest.length) return null;
  if (!e.rest.length && !/^[|>]/.test(inline)) return scalar(inline);
  return [inline, ...e.rest].join('\n').trim();
}

/**
 * @param {string} root
 * @param {{ path?: any }} [options]
 * @returns {{ path: any; has_front_matter: boolean; properties: {}; }}
 */
export function getProperties(root, { path } = {}) {
  const n = open(root, path, true),
    fm = frontMatter(n.doc);
  if (!fm) return { path: n.path, has_front_matter: false, properties: {} };
  const properties = {};
  for (const e of entries(n.doc, fm)) if (!(e.key in properties)) properties[e.key] = valueOf(e);
  return { path: n.path, has_front_matter: true, properties };
}

const needsQuote = s =>
  s === '' ||
  /^\s|\s$/.test(s) ||
  /[:#]\s|\s#|:$/.test(s) ||
  /^[-?:,[\]{}#&*!|>'"%@`]/.test(s) ||
  /^(true|false|null|~|yes|no|on|off)$/i.test(s) ||
  /^-?\d+(\.\d+)?$/.test(s);

function out(v) {
  if (v === null) return '';
  if (typeof v === 'string') return needsQuote(v) ? JSON.stringify(v) : v;
  return String(v);
}

const okScalar = v =>
  v === null ||
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v)) ||
  (typeof v === 'string' && !/[\n\r]/.test(v));

/**
 * @param {string} root
 * @param {{ path?: any, key?: any, value?: any }} [options]
 * @returns {object}
 */
export function setProperty(root, { path, key, value } = {}) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9_][^:#\n]*$/.test(key) || key !== key.trim())
    fail('key must be a plain property name such as "status" (no colon, no # and no line break).');
  const isList = Array.isArray(value);
  if (value === undefined || !(isList ? value.every(v => okScalar(v) && v !== null) : okScalar(value)))
    fail('value must be a string, number, boolean, null, or a list of strings and numbers (one line each).');
  const n = open(root, path, true),
    d = n.doc,
    fm = frontMatter(d);
  if (key === 'kanban-plugin' && K.isKanban(d.text))
    fail('kanban-plugin makes this note a board; it is not changed here.');
  const asLines = isList
    ? value.length
      ? [`${key}:`, ...value.map(v => `  - ${out(v)}`)]
      : [`${key}: []`]
    : [`${key}: ${out(value)}`.trimEnd()];
  let change,
    created = false;
  const hit = fm && entries(d, fm).find(e => e.key === key);
  if (!fm) {
    created = true;
    change = { from: 0, to: 0, insert: `---\n${asLines.join('\n')}\n---\n` };
  } else if (!hit) {
    let k = fm.end - 1;
    while (k > 0 && d.ls[k].trim() === '') k--;
    change = { from: d.next(k), to: d.next(k), insert: asLines.join('\n') + '\n' };
  } else {
    const was = valueOf(hit);
    if (JSON.stringify(was) === JSON.stringify(value)) return { path: n.path, key, value, changed: false };
    const line = d.ls[hit.start];
    if (!isList && hit.end === hit.start + 1) {
      const colon = line.indexOf(':'),
        rest = line.slice(colon + 1),
        body = rest.replace(/\s+$/, '');
      const vs = rest.length - rest.trimStart().length,
        tail = rest.slice(dropComment(rest.trimStart()).length + vs);
      const keep = /^\s*#/.test(tail) ? tail.replace(/\s+$/, '') : '';
      void body;
      change = {
        from: d.starts[hit.start] + colon + 1,
        to: d.starts[hit.start] + line.length,
        insert: (out(value) === '' ? '' : ' ' + out(value)) + keep,
      };
    } else {
      change = {
        from: d.starts[hit.start],
        to: d.starts[hit.end - 1] + d.ls[hit.end - 1].length,
        insert: asLines.join('\n'),
      };
    }
  }
  const changed = save(n, [change]);
  return { path: n.path, key, value, changed, created_front_matter: created || undefined };
}
