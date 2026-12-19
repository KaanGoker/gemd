// @ts-check
// The properties form of a note: its front matter read as rows (key, type, value) for the editor, or as "invalid" when
// the YAML is not plain enough to show as a form. Pure; the webview draws it and src/core/propsEdit.mjs edits it.
import { Doc } from './doc.mjs';
import { entries, frontMatter, valueOf } from './frontmatter.mjs';

/** @typedef {'text' | 'number' | 'checkbox' | 'date' | 'datetime' | 'list' | 'complex'} PropType */
/** @typedef {{ key: string, type: PropType, value: PropValue, line: number, span: number }} PropRow */
/** @typedef {{ rows: PropRow[], end: number, invalid?: undefined }
 *   | { invalid: string, end: number, rows?: undefined }} Form */

export const MAX_LINES = 2000;
const MAX_ROWS = 200;

const KEY_LINE = /^([A-Za-z0-9_][^:#]*?)\s*:(\s.*|)$/;
const DQ = /^"(?:[^"\\]|\\.)*"\s*(?:#.*)?$/;
const SQ = /^'(?:[^']|'')*'\s*(?:#.*)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/;

/**
 * The end of a flow list `[...]` that starts at s[0]: index of its `]`, or -1 (quote aware, one line).
 * @param {string} s
 * @returns {number}
 */
export function flowEnd(s) {
  let q = '';
  for (let i = 1; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = '';
    } else if (c === '"' || c === "'") q = c;
    else if (c === ']') return i;
    else if (c === '[' || c === '{') return -1;
  }
  return -1;
}

/**
 * Why one top-level value is not plain YAML for the form, or ''.
 * @param {string} inline
 * @returns {string}
 */
function badInline(inline) {
  const v = inline.trim();
  if (!v || /^#/.test(v)) return '';
  if (v[0] === '"') return DQ.test(v) ? '' : 'an unclosed quote';
  if (v[0] === "'") return SQ.test(v) ? '' : 'an unclosed quote';
  if (v[0] === '[') {
    const e = flowEnd(v);
    return e < 0 ? 'a list that is not closed on its line' : /^\s*(#.*)?$/.test(v.slice(e + 1)) ? '' : 'text after a list';
  }
  if (v[0] === '{' || /^[|>&*!]/.test(v)) return '';
  if (/:\s/.test(v.replace(/\s+#.*$/, ''))) return 'a value with a colon and a space in it';
  return '';
}

/**
 * Why the front matter between line 1 and `end` cannot be a form, or ''. Bounded: one pass over the lines.
 * @param {string[]} ls
 * @param {number} end
 * @returns {string}
 */
function invalidReason(ls, end) {
  if (end > MAX_LINES) return 'the front matter is very long';
  const seen = new Set();
  let key = false;
  for (let i = 1; i < end; i++) {
    const l = ls[i];
    if (!l.trim() || l.startsWith('#')) continue;
    if (/^\s*\t/.test(l)) return `line ${i + 1} is indented with a tab`;
    const m = KEY_LINE.exec(l);
    if (m) {
      if (seen.has(m[1])) return `the key "${m[1]}" appears twice`;
      seen.add(m[1]);
      key = true;
      const bad = badInline(m[2]);
      if (bad) return `line ${i + 1} has ${bad}`;
    } else if (!key || !/^\s/.test(l)) return `line ${i + 1} is not a property`;
  }
  return seen.size > MAX_ROWS ? 'there are too many properties' : '';
}

/**
 * @param {unknown} v
 * @returns {PropType}
 */
function scalarType(v) {
  if (typeof v === 'boolean') return 'checkbox';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'string') return DATE.test(v) ? 'date' : DATETIME.test(v) ? 'datetime' : 'text';
  return 'text';
}

/**
 * @param {Doc} d
 * @param {ReturnType<typeof entries>[number]} e
 * @returns {{ type: PropType, value: PropValue }}
 */
function rowValue(d, e) {
  const inline = e.inline.trim();
  const items = e.rest.filter(l => l.trim());
  if (/^[|>&*!{]/.test(inline) || (inline && e.rest.length)) return { type: 'complex', value: [e.inline, ...e.rest].join('\n').trim() };
  if (!inline && items.length) {
    const block = items.every(l => /^\s*- /.test(l) && !/^\s*- [^"'[{]*:(\s|$)/.test(l) && !/^\s*- *$/.test(l));
    if (!block) return { type: 'complex', value: e.rest.join('\n').trim() };
  }
  const value = valueOf(e);
  if (Array.isArray(value)) return { type: 'list', value };
  if (typeof value === 'string' && inline === '' ) return { type: 'complex', value };
  return { type: scalarType(value), value };
}

/**
 * The rows of the text's front matter; null when the note has none (or never closes it), else the form or why not.
 * @param {string} text
 * @returns {Form | null}
 */
export function readForm(text) {
  const d = new Doc(text),
    fm = frontMatter(d);
  if (!fm || fm === 'open') return null;
  const bad = invalidReason(d.ls, fm.end);
  if (bad) return { invalid: bad, end: fm.end };
  const rows = entries(d, fm).map(e => ({ key: e.key, line: e.start, span: e.end - e.start, ...rowValue(d, e) }));
  return { rows, end: fm.end };
}

/**
 * The value a new property of this type starts with.
 * @param {PropType} type
 * @param {string} [today]
 * @returns {PropValue}
 */
export function initialValue(type, today = '') {
  return type === 'number' ? 0 : type === 'checkbox' ? false : type === 'list' ? [] : type === 'date' ? today : '';
}

/**
 * Lines of the front matter the form does not show: comment lines, and the lines below the first of a nested or
 * multiline value. The form says how many, so nothing is hidden quietly.
 * @param {string} text
 * @param {Form} form
 * @returns {number}
 */
export function notShown(text, form) {
  if (!form.rows) return 0;
  const ls = text.split('\n');
  let n = 0;
  for (let i = 1; i < form.end; i++) if (/^\s*#/.test(ls[i])) n++;
  for (const r of form.rows) if (r.type === 'complex') n += r.span - 1;
  return n;
}
