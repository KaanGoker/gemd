// @ts-check
// Note properties (front matter) as pure functions: read them from a note's text, and work out the one minimal edit
// that sets a property. Used by the MCP tools and by the Bases view, so both change a note the same way.
import { Doc } from './doc.mjs';

/**
 * The front matter block of a doc: { end } (the closing line), null when there is none, 'open' when never closed.
 * @param {{ ls: string[] }} doc
 * @returns {{ end: number } | null | 'open'}
 */
export function frontMatter(doc) {
  if (doc.ls[0] === undefined || doc.ls[0].trimEnd() !== '---') return null;
  for (let i = 1; i < doc.ls.length; i++) if (/^(---|\.\.\.)\s*$/.test(doc.ls[i])) return { end: i };
  return 'open';
}

const KEY = /^([A-Za-z0-9_][^:#]*):(\s.*|)$/;

/**
 * Top-level keys of the front matter: { key, start, end (exclusive line), inline, rest (lines below) }.
 * @param {{ ls: string[] }} doc
 * @param {{ end: number }} fm
 * @returns {{ key: string, start: number, end: number, inline: string, rest: string[] }[]}
 */
export function entries(doc, fm) {
  const out = [];
  for (let i = 1; i < fm.end; i++) {
    const m = KEY.exec(doc.ls[i]);
    if (!m) continue;
    let e = i + 1;
    while (e < fm.end && !KEY.exec(doc.ls[e]) && !doc.ls[e].startsWith('#')) e++;
    while (e > i + 1 && doc.ls[e - 1].trim() === '') e--;
    out.push({ key: m[1].trimEnd(), start: i, end: e, inline: m[2].trim(), rest: doc.ls.slice(i + 1, e) });
    i = e - 1;
  }
  return out;
}

const dropComment = s => {
  const q = s[0];
  if (q === '"' || q === "'") {
    let i = 1;
    while (i < s.length && (s[i] !== q || (q === '"' && s[i - 1] === '\\'))) i++;
    return s.slice(0, i + 1) + s.slice(i + 1).replace(/(?<!\s)\s+#.*$/, '');
  }
  return s.replace(/(?<!\s)\s+#.*$/, '');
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

/**
 * @param {{ inline: string, rest: string[] }} e
 * @returns {PropValue}
 */
export function valueOf(e) {
  const inline = dropComment(e.inline);
  if (inline.startsWith('[') && inline.endsWith(']')) return splitFlow(inline.slice(1, -1)).map(scalar);
  if (!inline && e.rest.length && e.rest.every(l => /^\s*- /.test(l) || !l.trim()))
    return e.rest.filter(l => l.trim()).map(l => scalar(dropComment(l.replace(/^\s*- /, ''))));
  if (!inline && !e.rest.length) return null;
  if (!e.rest.length && !/^[|>]/.test(inline)) return scalar(inline);
  return [inline, ...e.rest].join('\n').trim();
}

/**
 * Add a key read from a file, the first one wins; `constructor` or `__proto__` is a key like any other.
 * @param {object} target
 * @param {string} key
 * @param {() => PropValue} value
 */
export const addOwn = (target, key, value) => {
  if (!Object.hasOwn(target, key))
    Object.defineProperty(target, key, { value: value(), enumerable: true, writable: true, configurable: true });
};

/**
 * The properties of a note's text (empty when it has no front matter).
 * @param {string} text
 * @returns {Record<string, PropValue>}
 */
export function readProperties(text) {
  const doc = new Doc(text),
    fm = frontMatter(doc),
    props = /** @type {Record<string, PropValue>} */ ({});
  if (!fm || fm === 'open') return props;
  for (const e of entries(doc, fm)) addOwn(props, e.key, () => valueOf(e));
  return props;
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

// One scalar as it is written in a front matter line (quoted only when plain text would read differently).
export { out as yamlScalar };

/**
 * @param {unknown} v
 * @returns {v is PropScalar}
 */
const okScalar = v =>
  v === null ||
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v)) ||
  (typeof v === 'string' && !/[\n\r]/.test(v));

/**
 * No line breaks or control characters of any kind (\r, U+2028 and U+2029 included): a key is one line.
 * @param {unknown} key
 * @returns {key is string}
 */
export const okKey = key =>
  typeof key === 'string' && /^[A-Za-z0-9_][^:#\u2028\u2029]*$/.test(key) && key === key.trim() &&
  ![...key].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

/**
 * @param {unknown} value
 * @returns {value is PropValue}
 */
export const okValue = value =>
  value !== undefined &&
  (Array.isArray(value) ? value.every(v => okScalar(v) && v !== null) : okScalar(value));

/**
 * The change that turns a written list into `value` and leaves the items that stay as they are: their quotes, indent
 * and comments. Null when the list is not plain (nested items, text that runs over lines); then it is written new.
 * @param {Doc} d
 * @param {{ start: number, end: number, inline: string, rest: string[] }} hit
 * @param {PropValue[]} value
 * @returns {{ from: number, to: number, insert: string } | null}
 */
function listChange(d, hit, value) {
  /** @type {(a: unknown, b: unknown) => boolean} */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b),
    inline = dropComment(hit.inline);
  if (!hit.rest.length && inline.startsWith('[') && inline.endsWith(']')) {
    const old = splitFlow(inline.slice(1, -1)).map(s => s.trim()),
      texts = value.map(v => old.find(s => same(scalar(s), v)) ?? out(v));
    if (texts.some(t => !/^["']/.test(t) && /[,[\]{}]/.test(t))) return null;
    const from = d.starts[hit.start] + d.ls[hit.start].indexOf('[');
    return { from, to: from + inline.length, insert: `[${texts.join(', ')}]` };
  }
  if (inline || !hit.rest.every(l => /^\s*(- |#|$)/.test(l))) return null;
  const ITEM = /^\s*- /,
    item = /** @param {string} l */ l => (ITEM.test(l) ? scalar(dropComment(l.replace(ITEM, ''))) : undefined),
    lines = hit.rest,
    at = lines.flatMap((l, i) => (item(l) === undefined ? [] : [i])),
    n = value.length;
  if (!at.length) return null;
  // Items that are the same from the top and from the bottom stay; only what lies between is written.
  let top = 0,
    end = 0;
  while (top < at.length && top < n && same(item(lines[at[top]]), value[top])) top++;
  const most = Math.min(at.length, n) - top;
  while (end < most && same(item(lines[at[at.length - 1 - end]]), value[n - 1 - end])) end++;
  const indent = /^\s*/.exec(lines[at[0]])[0],
    kept = at.slice(top, at.length - end),
    written = value.slice(top, n - end).map(v => {
      const stays = kept.find(i => same(item(lines[i]), v));
      if (stays === undefined) return `${indent}- ${out(v)}`;
      // A comment on its own line goes with the item below it.
      let lead = stays;
      while (lead > kept[0] && item(lines[lead - 1]) === undefined) lead--;
      return lines.slice(lead, stays + 1).join('\n');
    });
  const first = hit.start + 1;
  if (!kept.length) {
    // Only new items: after the last one that stayed on top, else before the first.
    const pos = top ? d.next(first + at[top - 1]) : d.starts[first + at[0]];
    return { from: pos, to: pos, insert: written.map(l => l + '\n').join('') };
  }
  const to = first + kept[kept.length - 1];
  if (!written.length) return { from: d.starts[first + kept[0]], to: d.next(to), insert: '' };
  return { from: d.starts[first + kept[0]], to: d.starts[to] + d.ls[to].length, insert: written.join('\n') };
}

/**
 * The edit that sets `key` to `value` in `d` (front matter intact except that one entry): `change` with offsets into
 * d.text, or null when the value is already there. The caller checked okKey and okValue.
 * @param {Doc} d
 * @param {string} key
 * @param {PropValue} value
 * @returns {{ change: { from: number, to: number, insert: string } | null, created: boolean }}
 */
export function propertyChange(d, key, value) {
  const fm = frontMatter(d);
  if (fm === 'open') throw new Error('The note starts with --- but the front matter has no closing --- line.');
  const isList = Array.isArray(value);
  const asLines = isList
    ? value.length
      ? [`${key}:`, ...value.map(v => `  - ${out(v)}`)]
      : [`${key}: []`]
    : [`${key}: ${out(value)}`.trimEnd()];
  const hit = fm && entries(d, fm).find(e => e.key === key);
  if (!fm) return { created: true, change: { from: 0, to: 0, insert: `---\n${asLines.join('\n')}\n---\n` } };
  if (!hit) {
    let k = fm.end - 1;
    while (k > 0 && d.ls[k].trim() === '') k--;
    return { created: false, change: { from: d.next(k), to: d.next(k), insert: asLines.join('\n') + '\n' } };
  }
  if (JSON.stringify(valueOf(hit)) === JSON.stringify(value)) return { created: false, change: null };
  const inList = isList && value.length ? listChange(d, hit, value) : null;
  if (inList) return { created: false, change: inList };
  const line = d.ls[hit.start];
  if (!isList && hit.end === hit.start + 1) {
    const colon = line.indexOf(':'),
      rest = line.slice(colon + 1),
      vs = rest.length - rest.trimStart().length,
      tail = rest.slice(dropComment(rest.trimStart()).length + vs),
      keep = /^\s*#/.test(tail) ? tail.replace(/\s+$/, '') : '';
    return {
      created: false,
      change: {
        from: d.starts[hit.start] + colon + 1,
        to: d.starts[hit.start] + line.length,
        insert: (out(value) === '' ? '' : ' ' + out(value)) + keep,
      },
    };
  }
  return {
    created: false,
    change: {
      from: d.starts[hit.start],
      to: d.starts[hit.end - 1] + d.ls[hit.end - 1].length,
      insert: asLines.join('\n'),
    },
  };
}
