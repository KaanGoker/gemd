// @ts-check
import { okKey } from '../frontmatter.mjs';
// Property ids of a Base: `file.name`, `note.price` (or just `price`), `formula.age`; how to show them.

const FILE_NAMES = {
  'file.name': 'Name',
  'file.basename': 'Name',
  'file.path': 'Path',
  'file.folder': 'Folder',
  'file.ext': 'Extension',
  'file.size': 'Size',
  'file.ctime': 'Created',
  'file.mtime': 'Modified',
  'file.tags': 'Tags',
  'file.links': 'Links',
  'file.backlinks': 'Backlinks',
  'file.embeds': 'Embeds',
};

/**
 * The id written the one standard way: bare names become `note.<name>`.
 * @param {string} id
 * @returns {string}
 */
export const canon = id => {
  const s = String(id).trim();
  return /^(file|note|formula)\./.test(s) ? s : `note.${s}`;
};

/**
 * What a column header says: the `properties` displayName, else the file property's name, else the key.
 * @param {string} id
 * @param {Record<string, { displayName?: unknown }>} [properties]
 * @returns {string}
 */
export function label(id, properties = {}) {
  const c = canon(id);
  for (const k of [id, c, c.replace(/^note\./, '')]) {
    const dn = properties?.[k]?.displayName;
    if (typeof dn === 'string' && dn) return dn;
  }
  return FILE_NAMES[c] || c.replace(/^(note|formula)\./, '');
}

/**
 * The front matter key a column edits, or null when it is not a plain note property.
 * @param {string} id
 * @returns {string | null}
 */
export const editableKey = id => {
  const key = canon(id).startsWith('note.') ? canon(id).slice(5) : null;
  return key && okKey(key) ? key : null;
};

/**
 * The expression that reads a property id.
 * @param {string} id
 * @returns {string}
 */
export function propExpr(id) {
  const c = canon(id);
  return c.startsWith('note.') && !/^note\.[A-Za-z_$][\w$]*$/.test(c) ? `note["${c.slice(5).replace(/"/g, '\\"')}"]` : c;
}
