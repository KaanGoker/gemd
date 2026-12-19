// @ts-check
// Editing a property from a table cell: the text typed into the cell as a value, and the one minimal edit that sets it
// in the note. The `.base` file is never edited.
import { Doc } from '../doc.mjs';
import { okKey, okValue, propertyChange } from '../frontmatter.mjs';

const NUM = /^-?\d+(\.\d+)?$/;

/**
 * The value for what was typed into a cell, shaped like the value that was there (a number stays a number, a list
 * is comma separated); empty text clears the property to null, or to [] for a list.
 * @param {string} typed
 * @param {PropValue | undefined} was the value that was there
 * @returns {PropValue}
 */
export function parseInput(typed, was) {
  const t = String(typed).trim();
  if (Array.isArray(was))
    return t === ''
      ? []
      : t
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
          .map(s => (NUM.test(s) ? Number(s) : s));
  if (t === '') return null;
  if (typeof was === 'boolean' && /^(true|false)$/i.test(t)) return t.toLowerCase() === 'true';
  if (NUM.test(t) && (typeof was === 'number' || was === null || was === undefined)) return Number(t);
  return t.replace(/[\r\n]+/g, ' ');
}

/**
 * The edit that sets `key` to `value` in the note text: { from, to, insert } against `text` as it is (line breaks
 * and all), or null when nothing changes. Throws an Error with a plain message when the edit is refused.
 * @param {string} text
 * @param {string} key
 * @param {unknown} value
 * @returns {Change | null}
 */
export function propertyEdit(text, key, value) {
  if (!okKey(key)) throw new Error(`"${key}" is not a property name this view can write.`);
  if (!okValue(value)) throw new Error('That value cannot be written as one front matter line.');
  const doc = new Doc(text),
    { change } = propertyChange(doc, key, value);
  if (!change) return null;
  const eol = doc.eol;
  return {
    from: doc.at(change.from) - doc.bom,
    to: doc.at(change.to) - doc.bom,
    insert: change.insert.replace(/\n/g, eol),
  };
}
