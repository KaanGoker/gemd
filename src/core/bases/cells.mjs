// @ts-check
// A computed value as a table cell the webview can draw: plain JSON, no classes.
import { FileObj, Link, dateText, toStr, typeOf } from './types.mjs';

/**
 * @typedef {{ t: string, v?: string | number | boolean | Cell[], path?: string, reason?: string }} Cell
 */

// A cell shows at most this many values in all, so a deeply shared list cannot grow into a huge page.
const SHOWN = 60;

/**
 * @param {BValue} v
 * @param {{ left: number }} [room]
 * @returns {Cell}
 */
export function cellOf(v, room = { left: SHOWN }) {
  switch (typeOf(v)) {
    case 'null':
      return { t: 'empty' };
    case 'boolean':
      return { t: 'bool', v };
    case 'number':
      return { t: 'number', v: Number.isInteger(v) ? v : Math.round(v * 1e6) / 1e6 };
    case 'date':
      return { t: 'date', v: dateText(v) };
    case 'list': {
      const items = [];
      for (const x of v) {
        if (--room.left < 0) {
          items.push({ t: 'text', v: '...' });
          break;
        }
        items.push(cellOf(x, room));
      }
      return { t: 'list', v: items };
    }
    case 'link':
      return { t: 'link', v: v.display || v.path, path: v.path };
    case 'file':
      return { t: 'link', v: v.note.basename, path: v.note.path };
    default:
      return { t: 'text', v: toStr(v) };
  }
}

/**
 * @param {string} src
 * @param {string} reason
 * @returns {Cell}
 */
export const unsupportedCell = (src, reason) => ({ t: 'unsupported', v: src, reason });

/**
 * What a card or header calls an image property value: a link to an attachment, a web address or a color.
 * @param {BValue} v
 * @returns {{ kind: 'link' | 'url' | 'color', value: string } | null}
 */
export function imageOf(v) {
  if (v instanceof FileObj) return { kind: 'link', value: v.note.path };
  if (v instanceof Link) return { kind: 'link', value: v.path };
  const s = toStr(v).trim();
  if (!s) return null;
  if (/^#[0-9a-f]{3,8}$/i.test(s)) return { kind: 'color', value: s };
  // Remote covers are never loaded: a base from a cloned vault could build a URL that reports who opened it.
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null;
  const l = /^!?\[\[([^\]|]+)/.exec(s);
  return { kind: 'link', value: l ? l[1] : s };
}
