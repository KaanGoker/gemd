// @ts-check
// Note properties (front matter): read them and set one, touching only that line.
import * as K from '../core/kanban.mjs';
import { fail } from './files.mjs';
import { open, save } from './doc.mjs';
import * as F from '../core/frontmatter.mjs';

// ---- properties ----

function frontMatter(doc) {
  const fm = F.frontMatter(doc);
  if (fm === 'open')
    fail('The note starts with --- but the front matter has no closing --- line. Fix that first (read_note shows it).');
  return fm;
}

/**
 * @param {string} root
 * @param {{ path?: unknown }} [options]
 * @returns {{ path: string; has_front_matter: boolean; properties: Record<string, unknown>; }}
 */
export function getProperties(root, { path } = {}) {
  const n = open(root, path, true),
    fm = frontMatter(n.doc);
  if (!fm) return { path: n.path, has_front_matter: false, properties: {} };
  /** @type {Record<string, unknown>} */
  const properties = {};
  for (const e of F.entries(n.doc, fm)) F.addOwn(properties, e.key, () => F.valueOf(e));
  return { path: n.path, has_front_matter: true, properties };
}

/**
 * @param {string} root
 * @param {{ path?: unknown, key?: unknown, value?: unknown }} [options]
 * @returns {Record<string, unknown>}
 */
export function setProperty(root, { path, key, value } = {}) {
  if (!F.okKey(key))
    fail('key must be a plain property name such as "status" (no colon, no # and no line break).');
  if (value === undefined || !F.okValue(value))
    fail('value must be a string, number, boolean, null, or a list of strings and numbers (one line each).');
  const n = open(root, path, true);
  frontMatter(n.doc);
  if (key === 'kanban-plugin' && K.isKanban(n.doc.text))
    fail('kanban-plugin makes this note a board; it is not changed here.');
  const { change, created } = F.propertyChange(n.doc, key, value);
  if (!change) return { path: n.path, key, value, changed: false };
  const changed = save(n, [change]);
  return { path: n.path, key, value, changed, created_front_matter: created || undefined };
}
