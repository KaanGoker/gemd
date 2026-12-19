// @ts-check
// Property edits of the form, as the one smallest change on the note's text: set a value, add, remove, change a list by
// its items. Everything else in the front matter (order, comments, other lines) stays byte for byte.
import { Doc } from './doc.mjs';
import { entries, frontMatter, okKey, okValue, propertyChange, valueOf, yamlScalar } from './frontmatter.mjs';
import { flowEnd } from './propsForm.mjs';

/**
 * @param {string} key
 * @param {unknown} value
 */
function check(key, value) {
  if (!okKey(key)) throw new Error(`"${key}" cannot be a property name.`);
  if (!okValue(value)) throw new Error('That value cannot be written as a property.');
}

/**
 * @param {Doc} d
 * @param {string} key
 */
function find(d, key) {
  const fm = frontMatter(d);
  if (!fm || fm === 'open') return null;
  return { fm, hit: entries(d, fm).find(e => e.key === key) || null };
}

/**
 * Set `key` to a value that is not a list (adds the property, and the front matter, when missing). Null when nothing
 * changes.
 * @param {string} text
 * @param {string} key
 * @param {PropValue} value
 * @returns {Change | null}
 */
export function setValue(text, key, value) {
  check(key, value);
  return propertyChange(new Doc(text), key, value).change;
}

/**
 * Remove the whole property (its line and the lines of its list). Null when it is not there.
 * @param {string} text
 * @param {string} key
 * @returns {Change | null}
 */
export function removeProperty(text, key) {
  const d = new Doc(text),
    f = find(d, key);
  if (!f?.hit) return null;
  return { from: d.starts[f.hit.start], to: d.next(f.hit.end - 1), insert: '' };
}

/**
 * @param {unknown[]} a
 * @param {unknown[]} b
 */
function sharedEnds(a, b) {
  let p = 0;
  while (p < a.length && p < b.length && Object.is(a[p], b[p])) p++;
  let s = 0;
  while (s < a.length - p && s < b.length - p && Object.is(a[a.length - 1 - s], b[b.length - 1 - s])) s++;
  return { p, s };
}

/**
 * Set a list property to `items`. A block list changes only the lines of the items added, removed or edited; a
 * `[a, b]` list stays on its line. Null when nothing changes.
 * @param {string} text
 * @param {string} key
 * @param {PropScalar[]} items
 * @returns {Change | null}
 */
export function setList(text, key, items) {
  check(key, items);
  const d = new Doc(text),
    f = find(d, key);
  const whole = () => propertyChange(d, key, items).change;
  if (!f?.hit || !items.length) return whole();
  const hit = f.hit,
    line = d.ls[hit.start],
    old = valueOf(hit);
  if (hit.inline.startsWith('[')) {
    const colon = line.indexOf(':'),
      at = colon + 1 + (line.slice(colon + 1).length - line.slice(colon + 1).trimStart().length),
      end = flowEnd(line.slice(at));
    if (end < 0) return whole();
    const insert = `[${items.map(yamlScalar).join(', ')}]`;
    const from = d.starts[hit.start] + at;
    return insert === line.slice(at, at + end + 1) ? null : { from, to: from + end + 1, insert };
  }
  const plain = hit.inline === '' && hit.rest.every(l => /^\s*- [^#]/.test(l));
  if (!plain || (old !== null && !Array.isArray(old))) return whole();
  const was = Array.isArray(old) ? old : [],
    { p, s } = sharedEnds(was, items);
  if (p === was.length && p === items.length) return null;
  const lead = hit.rest.length ? /^\s*/.exec(hit.rest[0])?.[0] ?? '  ' : '  ';
  const first = hit.start + 1 + p,
    last = hit.start + 1 + was.length - s; // lines [first, last) go
  const insert = items.slice(p, items.length - s).map(v => `${lead}- ${yamlScalar(v)}\n`).join('');
  const from = first < d.ls.length ? d.starts[first] : d.text.length;
  const to = last > first ? d.next(last - 1) : from;
  return { from, to, insert };
}

/**
 * Add a property that is not there yet; an error when the key exists (use setValue / setList).
 * @param {string} text
 * @param {string} key
 * @param {PropValue} value
 * @returns {Change | null}
 */
export function addProperty(text, key, value) {
  check(key, value);
  const d = new Doc(text);
  if (find(d, key)?.hit) throw new Error(`There is already a property "${key}".`);
  return propertyChange(d, key, value).change;
}

/**
 * The text with the change applied (for tests and for pure callers).
 * @param {string} text
 * @param {Change | null} c
 * @returns {string}
 */
export const applyChange = (text, c) => (c ? text.slice(0, c.from) + c.insert + text.slice(c.to) : text);
