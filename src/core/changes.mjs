// @ts-check
// What changed in a file since the user last saw it: a line diff (Myers) between a baseline and the current text,
// the range edit that puts one hunk back, and the baseline kept in step with the user's own edits.
// Text is `\n` only, like the rest of the webview. A hunk: {fromLine, toLine, oldFrom, oldLines, newLines};
// lines [fromLine, toLine) of the current text replaced lines [oldFrom, oldFrom + oldLines.length) of the baseline.
import { parse } from './kanban.mjs';

// Past this many edits the middle part is shown as one hunk instead of searched further.
const MAX_D = 1000;

// Pairs [i, j] of equal lines a[i] === b[j], in order, for a shortest edit script.
function matches(a, b) {
  const n = a.length,
    m = b.length,
    max = n + m,
    off = max + 1;
  const v = new Int32Array(2 * max + 3),
    trace = [];
  for (let d = 0; d <= Math.min(max, MAX_D); d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1,
        y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) return back(trace, d, n, m);
    }
  }
  return null;
}

function back(trace, D, x, y) {
  const out = [];
  for (let d = D; d > 0; d--) {
    const t = trace[d],
      at = k => t[k + d + 1],
      k = x - y;
    const pk = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const px = at(pk),
      py = px - pk,
      sx = pk === k + 1 ? px : px + 1;
    while (x > sx) out.push([--x, --y]);
    x = px;
    y = py;
  }
  while (x > 0) out.push([--x, --y]);
  return out.reverse();
}

/**
 * @param {any} base
 * @param {any} cur
 * @returns {{ fromLine: number; toLine: number; oldFrom: number; oldLines: any; newLines: any; }[]}
 */
export function diff(base, cur) {
  if (base === cur) return [];
  const a = base.split('\n'),
    b = cur.split('\n');
  let s = 0,
    e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const am = a.slice(s, a.length - e),
    bm = b.slice(s, b.length - e);
  const pairs = (matches(am, bm) || []).map(([i, j]) => [i + s, j + s]);
  pairs.push([a.length - e, b.length - e]);
  const out = [];
  let pi = s,
    pj = s;
  for (const [i, j] of pairs) {
    if (i > pi || j > pj)
      out.push({ fromLine: pj, toLine: j, oldFrom: pi, oldLines: a.slice(pi, i), newLines: b.slice(pj, j) });
    pi = i + 1;
    pj = j + 1;
  }
  return out;
}

/**
 * @param {any} h
 * @returns {string}
 */
export const kind = h => (!h.oldLines.length ? 'add' : !h.newLines.length ? 'delete' : 'change');

const starts = lines => {
  const s = [0];
  for (let i = 0; i < lines.length; i++) s.push(s[i] + lines[i].length + 1);
  return s;
};

// The one {from, to, insert} edit on `cur` that puts the old lines of `h` back; the rest of the text is untouched.
/**
 * @param {any} cur
 * @param {any} h
 * @returns {{ from: number; to: number; insert: any; } | { from: any; to: any; insert: string; }}
 */
export function revertHunk(cur, h) {
  const lines = cur.split('\n'),
    st = starts(lines),
    n = lines.length,
    f = h.fromLine,
    t = h.toLine;
  const old = h.oldLines.join('\n');
  if (h.newLines.length && h.oldLines.length) return { from: st[f], to: st[t] - 1, insert: old };
  if (h.newLines.length)
    return t < n ? { from: st[f], to: st[t], insert: '' } : { from: f > 0 ? st[f] - 1 : 0, to: cur.length, insert: '' };
  return f < n
    ? { from: st[f], to: st[f], insert: old + '\n' }
    : { from: cur.length, to: cur.length, insert: '\n' + old };
}

// The baseline after the user's own edit `changes` ({from, to, insert} on `cur`, not overlapping): an edit inside
// lines that match the baseline happens there too; an edit touching outside-changed lines leaves it, so they stay
// marked.
/**
 * @param {any} base
 * @param {any} cur
 * @param {Change[]} changes
 * @returns {Change[]}
 */
export function carry(base, cur, changes) {
  const sorted = [...changes].sort((x, y) => y.from - x.from);
  const put = (t, from, to, ins) => t.slice(0, from) + ins + t.slice(to);
  if (base === cur) return sorted.reduce((t, c) => put(t, c.from, c.to, c.insert), base);
  const bl = base.split('\n'),
    cl = cur.split('\n'),
    bs = starts(bl),
    cs = starts(cl),
    segs = [];
  let pc = 0,
    pb = 0;
  for (const h of [...diff(base, cur), { fromLine: cl.length, toLine: cl.length, oldFrom: bl.length, oldLines: [] }]) {
    if (h.fromLine > pc) segs.push({ c0: cs[pc], c1: cs[h.fromLine] - 1, b0: bs[pb] });
    pc = h.toLine;
    pb = h.oldFrom + h.oldLines.length;
  }
  const fit = c => {
    const s = segs.find(g => g.c0 <= c.from && c.to <= g.c1);
    if (s) base = put(base, s.b0 + c.from - s.c0, s.b0 + c.to - s.c0, c.insert);
    return !!s;
  };
  for (const c of sorted) {
    if (fit(c)) continue;
    // One wide edit (an undo, a multi-line delete): its changed lines one by one, so the parts on unmarked lines still
    // count as the user's.
    const next = put(cur, c.from, c.to, c.insert);
    for (const e of diff(next, cur).reverse()) fit(revertHunk(cur, e));
  }
  return base;
}

// Board cards (by `start` in `cur`) that are new or different since `base`: a card counts as seen when the same card
// text sat in a list of the same name then, so a card moved to another list or edited is marked, a reorder is not.
/**
 * @param {any} base
 * @param {any} cur
 * @returns {Set<any>}
 */
export function changedCards(base, cur) {
  const path = l => (l.parent ? path(l.parent) + '\n' : '') + (l.archive ? '*** ' : '') + l.title;
  const keys = t =>
    parse(t).flatMap(l =>
      l.cards.map(c => /** @type {[string, Card]} */ ([path(l) + '\n' + t.slice(c.start, c.end).trimEnd(), c])),
    );
  const seen = new Map(),
    out = new Set();
  for (const [k] of keys(base)) seen.set(k, (seen.get(k) || 0) + 1);
  for (const [k, c] of keys(cur)) {
    const n = seen.get(k) || 0;
    if (n) seen.set(k, n - 1);
    else out.add(c.start);
  }
  return out;
}
