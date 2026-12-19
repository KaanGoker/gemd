// @ts-check
// First run: Gemd's editor is an option, so a vault asks once whether its notes should open in Gemd.

const own = a => (a && typeof a === 'object' && !Array.isArray(a) ? a : {});

/**
 * Some `workbench.editorAssociations` entry already decides how `*.md` opens (Gemd, text or another editor).
 * @param {Record<string, string>} assoc
 * @returns {boolean}
 */
export const hasMd = assoc => Object.keys(own(assoc)).some(k => /(^|\/)\*\.md$/i.test(k));

/**
 * The workspace's own associations with `*.md` pointed at Gemd; every other entry stays.
 * @param {Record<string, string>} assoc
 * @param {string} view
 * @returns {Record<string, string>}
 */
export const withGemd = (assoc, view) => ({ ...own(assoc), '*.md': view });

/**
 * Ask only in a vault, only once per workspace, never after "Never", and not when `*.md` is already set.
 * @param {{ vault?: boolean, assoc?: Record<string, string>, never?: boolean, asked?: boolean }} options
 * @returns {boolean}
 */
export const shouldAsk = ({ vault, assoc, never, asked }) => !!vault && !never && !asked && !hasMd(assoc);
