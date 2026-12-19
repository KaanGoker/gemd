// @ts-check
// Tasks view "Sort by": a view setting per box, never written to the file.
// Keys: '' my order (file order), 'soon' and 'late' by date (tasks without a date last in both), 'title' A to Z.
export const SORTS = [
  { key: '', name: 'My order' },
  { key: 'soon', name: 'Date: soonest first' },
  { key: 'late', name: 'Date: latest first' },
  { key: 'title', name: 'Title A to Z' },
];

/**
 * A sorted copy of `items`; `dueOf` gives 'YYYY-MM-DD' (optionally ' HH:MM') or '', `titleOf` the plain title.
 * Ties keep their file order.
 * @template T
 * @param {T[]} items
 * @param {string} mode
 * @param {(item: T) => string} dueOf
 * @param {(item: T) => string} titleOf
 * @returns {T[]}
 */
export function sortTasks(items, mode, dueOf, titleOf) {
  const rows = items.map((it, i) => ({ it, i }));
  /** @type {((a: { it: T }, b: { it: T }) => number) | null} */
  let cmp = null;
  if (mode === 'soon' || mode === 'late') {
    const sign = mode === 'soon' ? 1 : -1;
    cmp = (a, b) => {
      const x = dueOf(a.it),
        y = dueOf(b.it);
      if (!x !== !y) return x ? -1 : 1;
      return x === y ? 0 : (x < y ? -1 : 1) * sign;
    };
  } else if (mode === 'title') {
    cmp = (a, b) => titleOf(a.it).toLowerCase().localeCompare(titleOf(b.it).toLowerCase());
  }
  if (cmp) rows.sort((a, b) => cmp(a, b) || a.i - b.i);
  return rows.map(r => r.it);
}
