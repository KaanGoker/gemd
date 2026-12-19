// @ts-check
// Run a Base over the notes of the vault: filter, sort, limit, group, and the cells of the chosen view.
import { evaluate } from './evaluate.mjs';
import { DEADLINE_MS, STEPS_TOTAL } from './budget.mjs';
import { Unsupported, compare, toStr, truthy } from './types.mjs';
import { canon, editableKey, label, propExpr } from './props.mjs';
import { cellOf, imageOf, unsupportedCell } from './cells.mjs';
import { noteFinder } from './note.mjs';

/**
 * @typedef {import('./note.mjs').BaseNote} BaseNote
 * @typedef {import('./parse.mjs').Base} Base
 * @typedef {{ id: string, label: string, key: string | null }} Column
 * @typedef {{ path: string, title: string, cells: import('./cells.mjs').Cell[], raw: PropValue[],
 *   image?: { kind: string, value: string } | null }} Row
 * @typedef {{ label: string | null, rows: Row[] }} Group
 * @typedef {{ views: { name: string, type: string }[], view: number, type: 'cards' | 'table', columns: Column[],
 *   groups: Group[], total: number, shown: number, sort: { id: string, dir: 'ASC' | 'DESC' } | null,
 *   cardSize: number | null, imageFit: string | null, imageAspectRatio: number | null, warnings: string[] }} BaseResult
 */

// One filter: a string expression, or { and | or | not: [...] }. An unsupported expression is noted and counts as true.
function passes(f, ctx, warn) {
  if (f === null || f === undefined) return true;
  if (typeof f === 'string') {
    try {
      return truthy(evaluate(f, ctx));
    } catch (e) {
      if (!(e instanceof Unsupported)) throw e;
      warn(`filter ${f}`, e.message);
      return true;
    }
  }
  if (typeof f !== 'object') return true;
  const list = k => (Array.isArray(f[k]) ? f[k] : [f[k]]);
  if ('and' in f) return list('and').every(x => passes(x, ctx, warn));
  if ('or' in f) return list('or').some(x => passes(x, ctx, warn));
  if ('not' in f) return !list('not').some(x => passes(x, ctx, warn));
  return true;
}

const sortValue = (id, ctx) => {
  try {
    return evaluate(propExpr(id), ctx);
  } catch {
    return null;
  }
};

// Stable sort by the specs in order; empty values stay last in both directions.
function sortNotes(notes, specs, ctxOf) {
  if (!specs.length) return [...notes].sort((a, b) => compare(a.basename, b.basename));
  const keyed = notes.map(n => ({ n, k: specs.map(s => sortValue(s.property, ctxOf(n))) }));
  keyed.sort((a, b) => {
    for (let i = 0; i < specs.length; i++) {
      const x = a.k[i],
        y = b.k[i],
        c = compare(x, y);
      if (c !== 0) return (x === null || y === null ? 1 : specs[i].direction === 'DESC' ? -1 : 1) * c;
    }
    return compare(a.n.basename, b.n.basename);
  });
  return keyed.map(k => k.n);
}

function columnsOf(view, rows) {
  if (view.order?.length) return view.order;
  const keys = [];
  for (const n of rows)
    for (const k of Object.keys(n.props)) if (!keys.includes(k) && keys.length < 8) keys.push('note.' + k);
  return ['file.name', ...keys];
}

/**
 * @typedef {{ view?: number | string, sort?: { id: string, dir: 'ASC' | 'DESC' } | null, thisNote?: BaseNote | null,
 *   now?: number, deadlineMs?: number }} RunOptions
 */

/**
 * The result of one view of `base`: columns, rows (grouped), warnings. `opts.sort` is the view-only sort a header
 * click sets; it replaces the view's own sort and never touches the base.
 * @param {Base} base
 * @param {BaseNote[]} notes
 * @param {RunOptions} [opts]
 * @returns {BaseResult}
 */
export function runBase(base, notes, opts = {}) {
  const now = opts.now ?? Date.now(),
    find = noteFinder(notes),
    cache = new Map(),
    warnings = new Map(),
    budget = { left: STEPS_TOTAL },
    deadline = Date.now() + (opts.deadlineMs ?? DEADLINE_MS);
  const warn = (what, why) => warnings.set(what, `${what}: ${why}`);
  const named = typeof opts.view === 'string' ? base.views.findIndex(v => v.name === opts.view) : opts.view;
  const vi = Number.isInteger(named) && named >= 0 && named < base.views.length ? named : 0,
    view = base.views[vi];
  const ctxOf = note => ({
    note,
    thisNote: opts.thisNote ?? null,
    now,
    formulas: base.formulas,
    cache,
    find,
    total: budget,
    deadline,
  });
  let rows = notes.filter(n => passes(base.filters, ctxOf(n), warn) && passes(view.filters, ctxOf(n), warn));
  const sortSpecs = opts.sort ? [{ property: opts.sort.id, direction: opts.sort.dir }] : view.sort;
  rows = sortNotes(rows, sortSpecs, ctxOf);
  const total = rows.length;
  if (view.limit !== null && view.limit >= 0) rows = rows.slice(0, view.limit);
  const ids = columnsOf(view, rows);
  const columns = ids.map(id => ({ id: canon(id), label: label(id, base.properties), key: editableKey(id) }));
  const build = n => {
    const ctx = ctxOf(n),
      cells = [],
      raw = [];
    for (const c of columns) {
      const expr = propExpr(c.id);
      try {
        cells.push(cellOf(evaluate(expr, ctx)));
      } catch (e) {
        if (!(e instanceof Unsupported)) throw e;
        warn(expr, e.message);
        cells.push(unsupportedCell(expr, e.message));
      }
      raw.push(c.key !== null && Object.hasOwn(n.props, c.key) ? n.props[c.key] : null);
    }
    /** @type {Row} */
    const row = { path: n.path, title: n.basename, cells, raw };
    if (view.image) row.image = imageOf(sortValue(view.image, ctx));
    return row;
  };
  const built = rows.map(build);
  /** @type {Group[]} */
  let groups = [{ label: null, rows: built }];
  if (view.groupBy) {
    const by = new Map();
    rows.forEach((n, i) => {
      const v = sortValue(view.groupBy.property, ctxOf(n)),
        k = v === null ? '' : toStr(v);
      if (!by.has(k)) by.set(k, { v, rows: [] });
      by.get(k).rows.push(built[i]);
    });
    const dir = view.groupBy.direction === 'DESC' ? -1 : 1;
    groups = [...by.values()]
      .sort((a, b) => (a.v === null || b.v === null ? compare(a.v, b.v) : dir * compare(a.v, b.v)))
      .map(g => ({ label: g.v === null ? 'No value' : toStr(g.v), rows: g.rows }));
  }
  return {
    views: base.views.map(v => ({ name: v.name, type: v.type })),
    view: vi,
    type: view.type === 'cards' ? 'cards' : 'table',
    columns,
    groups,
    total,
    shown: built.length,
    sort: opts.sort || (view.sort[0] ? { id: canon(view.sort[0].property), dir: view.sort[0].direction } : null),
    cardSize: view.cardSize,
    imageFit: view.imageFit,
    imageAspectRatio: view.imageAspectRatio,
    warnings: [
      ...(view.type !== 'table' && view.type !== 'cards' ? [`The ${view.type} view is shown as a table.`] : []),
      ...warnings.values(),
    ],
  };
}
