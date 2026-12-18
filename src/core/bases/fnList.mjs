// @ts-check
// Functions of lists. Each one charges its work and checks the size of what it will build before building it.
// `filter`, `map` and `reduce` take an expression run once per element, with `value` and `index` (and `acc` for
// reduce) in scope; they get their arguments unevaluated.
import { MAX_LIST, MAX_TEXT, Unsupported, compare, equals, toStr, truthy } from './types.mjs';
import { charge, sizeOf } from './budget.mjs';

// Every item of nested lists, counted before the flat list is built; stops past the list cap.
function flatten(l, ctx) {
  const out = [],
    stack = [[l, 0]];
  while (stack.length) {
    const top = stack.at(-1);
    if (top[1] >= top[0].length) {
      stack.pop();
      continue;
    }
    const x = top[0][top[1]++];
    charge(ctx, 1);
    if (Array.isArray(x)) stack.push([x, 0]);
    else {
      if (out.length >= MAX_LIST) throw new Unsupported('result too large');
      out.push(x);
    }
  }
  return out;
}

const bound = (l, i) => (i === undefined || i === null ? undefined : Number(i));

export const listMethods = {
  contains: (l, [v], ctx) => {
    charge(ctx, l.length * (1 + sizeOf(v)));
    return l.some(x => equals(x, v, ctx.tick));
  },
  containsAll: (l, a, ctx) => {
    charge(ctx, l.length * a.length * (1 + a.reduce((s, v) => s + sizeOf(v), 0)));
    return a.every(v => l.some(x => equals(x, v, ctx.tick)));
  },
  containsAny: (l, a, ctx) => {
    charge(ctx, l.length * a.length * (1 + a.reduce((s, v) => s + sizeOf(v), 0)));
    return a.some(v => l.some(x => equals(x, v, ctx.tick)));
  },
  flat: (l, _a, ctx) => flatten(l, ctx),
  isEmpty: l => l.length === 0,
  join: (l, [sep], ctx) => {
    const s = sep === undefined ? ',' : toStr(sep);
    let total = 0;
    const parts = [];
    for (const x of l) {
      const t = toStr(x);
      charge(ctx, t.length + 1);
      total += t.length + s.length;
      if (total > MAX_TEXT) throw new Unsupported('result too large');
      parts.push(t);
    }
    return parts.join(s);
  },
  reverse: l => [...l].reverse(),
  slice: (l, [a, b]) => l.slice(Number(a), bound(l, b)),
  sort: (l, _a, ctx) => {
    // n log n comparisons, each reading the text of two items.
    const text = l.reduce((n, x) => n + sizeOf(x), 0);
    charge(ctx, (l.length + text) * Math.ceil(Math.log2(l.length + 2)));
    return [...l].sort(compare);
  },
  unique: (l, _a, ctx) => {
    const seen = new Set(),
      out = [];
    for (const x of l) {
      const key = (Array.isArray(x) ? 'l' : typeof x) + ':' + toStr(x);
      charge(ctx, key.length + 1);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(x);
      }
    }
    return out;
  },
};

// (list, argument nodes, ev(node, locals), ctx) for the functions that run an expression per element.
export const lazyListMethods = {
  filter: (l, [n], ev, ctx) => {
    charge(ctx, l.length);
    return l.filter((value, index) => truthy(ev(n, { value, index })));
  },
  map: (l, [n], ev, ctx) => {
    charge(ctx, l.length);
    return l.map((value, index) => ev(n, { value, index }));
  },
  reduce: (l, [n, init], ev, ctx) => {
    charge(ctx, l.length);
    let acc = init ? ev(init, {}) : null;
    l.forEach((value, index) => {
      acc = ev(n, { value, index, acc });
    });
    return acc;
  },
};
