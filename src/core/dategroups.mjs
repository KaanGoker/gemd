// @ts-check
// Tasks view "Group by date": a box's open tasks under Today (with overdue), Tomorrow and After.
// Dates are calendar days `YYYY-MM-DD` read as UTC, like dueLabel, so no time zone shifts them.
export const GROUPS = [
  { key: 'today', name: 'Today' },
  { key: 'tomorrow', name: 'Tomorrow' },
  { key: 'after', name: 'After' },
];

const day = s => Date.parse(s + 'T00:00:00Z') / 864e5;
/**
 * @param {any} d
 * @param {number} n
 * @returns {string}
 */
export const plusDays = (d, n) => new Date((day(d) + n) * 864e5).toISOString().slice(0, 10);

// '' for no date, else today (today or overdue), tomorrow or after.
/**
 * @param {any} due
 * @param {string} now
 * @returns {string}
 */
export function bucketOf(due, now) {
  if (!due) return '';
  const n = day(due) - day(now);
  return n <= 0 ? 'today' : n === 1 ? 'tomorrow' : 'after';
}

// [{key, items}] in the order: no date (key ''), today, tomorrow, after; empty groups are left out.
// Inside a dated group items are sorted by date, ties keep their order.
/**
 * @param {any} items
 * @param {any} dueOf
 * @param {string} now
 * @returns {{ key: string; items: any; }[]}
 */
export function groupByDate(items, dueOf, now) {
  const by = { '': [], today: [], tomorrow: [], after: [] };
  for (const it of items) by[bucketOf(dueOf(it), now)].push(it);
  for (const k of ['today', 'after'])
    by[k] = by[k]
      .map((it, i) => [it, i])
      .sort(([a, i], [b, j]) => (dueOf(a) < dueOf(b) ? -1 : dueOf(a) > dueOf(b) ? 1 : i - j))
      .map(([it]) => it);
  return ['', 'today', 'tomorrow', 'after'].filter(k => by[k].length).map(key => ({ key, items: by[key] }));
}
