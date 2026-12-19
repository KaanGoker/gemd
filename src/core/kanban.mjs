// @ts-check
// Obsidian Kanban boards as pure text edits: every change is a list of {from, to, insert} ranges, never a rewrite.
// This file is the one door; the work is in kanbanModel.mjs, kanbanCards.mjs and kanbanLanes.mjs.

/**
 * @param {string} text
 * @param {Change[]} changes
 * @returns {string}
 */
export function apply(text, changes) {
  for (const c of [...changes].sort((a, b) => b.from - a.from))
    text = text.slice(0, c.from) + c.insert + text.slice(c.to);
  return text;
}

/**
 * The one change that turns `base` into `next`: the differing middle between a common prefix and suffix.
 * @param {string} base
 * @param {string} next
 * @returns {Change}
 */
export function diffRange(base, next) {
  let a = 0,
    b = 0;
  while (a < base.length && a < next.length && base[a] === next[a]) a++;
  while (b < base.length - a && b < next.length - a && base[base.length - 1 - b] === next[next.length - 1 - b]) b++;
  return { from: a, to: base.length - b, insert: next.slice(a, next.length - b) };
}

/**
 * Map board edits made on `base` onto `next` (the file after an outside change).
 * Edits outside the changed region shift; an edit inside it returns null (conflict).
 * @param {Change[]} changes
 * @param {string} base
 * @param {string} next
 * @returns {Change[] | null}
 */
export function rebase(changes, base, next) {
  const d = diffRange(base, next),
    delta = next.length - base.length;
  /** @type {Change[]} */
  const out = [];
  for (const c of changes) {
    if (c.to <= d.from) out.push(c);
    else if (c.from >= d.to) out.push({ ...c, from: c.from + delta, to: c.to + delta });
    else return null;
  }
  return out;
}

export * from './kanbanModel.mjs';
export * from './kanbanCards.mjs';
export * from './kanbanLanes.mjs';
