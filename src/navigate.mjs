// Navigation helpers, all pure: the line a link sits in, unlinked mentions, the vault search and the link graph.

import { linkTargets, makeLink } from './vault.mjs';
import { codeAt } from './links.mjs';
import { headings } from './headings.mjs';
import { isKanban, parse, withoutDate } from './kanban.mjs';
import { resolve } from './vault.mjs';

const ELLIPSIS = String.fromCharCode(0x2026);
const base = p => p.slice(p.lastIndexOf('/') + 1);
const titleOf = p => base(p).replace(/\.md$/i, '');

// Every internal link of one line with its whole span (`[[a|b]]`, `![[a]]`, `[t](a.md)`), not only the path part.
export function linkSpans(line) {
  return linkTargets(line).map(l => {
    const to = l.md ? line.indexOf(')', l.to) + 1 : line.indexOf(']]', l.to) + 2;
    return { path: l.path, from: l.index, to: to > l.to ? to : l.to };
  });
}

// The text to show for a link on `line` (the span from..to): the line without its list or quote marker, or the sentence
// with the link when the line is long, cut around the link when even that is long. `hl` is the span inside `text`.
export function snippet(line, from, to, max = 150) {
  const lead = /^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|>+\s?)?/.exec(line)[0].length;
  let s = Math.min(lead, from), e = Math.max(line.trimEnd().length, to);
  if (e - s > max) {
    let m, last = s;
    const before = /[.!?]["')\]]?\s+/g, head = line.slice(s, from);
    while ((m = before.exec(head))) last = s + m.index + m[0].length;
    s = last;
    const after = /[.!?]["')\]]?(?=\s|$)/.exec(line.slice(to));
    if (after) e = Math.min(e, to + after.index + after[0].length);
  }
  let left = '', right = '';
  if (e - s > max) {
    const budget = Math.max(0, max - (to - from)), before = Math.min(from - s, budget >> 1, 10), after = Math.min(e - to, budget - before);
    const a = from - Math.min(from - s, budget - after), b = to + after;
    if (a > s) left = ELLIPSIS;
    if (b < e) right = ELLIPSIS;
    s = a; e = b;
  }
  return { text: left + line.slice(s, e) + right, hl: [left.length + from - s, left.length + to - s] };
}

const wordChar = c => !!c && /[\p{L}\p{N}_]/u.test(c);

// Where `title` stands as plain text in a note: not in a link, code, URL, tag or the front matter; whole words only.
// Returns [{line, from, to}] (0-based line, character span).
export function mentions(text, title, min = 3) {
  const out = [], t = title.trim().toLowerCase();
  if (t.length < min || !text.toLowerCase().includes(t)) return out;
  const lines = text.split('\n'), isCode = codeAt(text);
  let at = 0, i = 0;
  if (lines[0] === '---') { const end = lines.indexOf('---', 1); if (end > 0) { for (; i <= end; i++) at += lines[i].length + 1; } }
  for (; i < lines.length; at += lines[i].length + 1, i++) {
    const line = lines[i], low = line.toLowerCase();
    if (!low.includes(t)) continue;
    const spans = linkSpans(line);
    for (let k = low.indexOf(t); k >= 0; k = low.indexOf(t, k + 1)) {
      const end = k + t.length;
      if (wordChar(line[k - 1]) || wordChar(line[end]) || '#[/@'.includes(line[k - 1] || ' ')) continue;
      if (spans.some(sp => k < sp.to && end > sp.from) || isCode(at + k)) continue;
      const word = /\S*$/.exec(line.slice(0, k))[0] + /^\S*/.exec(line.slice(k))[0];
      if (/:\/\//.test(word) || /^www\./i.test(word)) continue;
      out.push({ line: i, from: k, to: end });
    }
  }
  return out;
}

// The range edit that turns one mention into a link: `[[Title]]`, or `[[Title|mention]]` when the words differ.
export function linkItEdit(ix, line, { from, to }, target, source, opts = {}) {
  return { from, to, insert: makeLink(ix, target, source, { ...opts, alias: line.slice(from, to) }) };
}

// What the vault search can find in one note: the note itself, its headings and, for a Kanban board, its cards.
export function searchEntries(path, text) {
  const out = [{ kind: 'note', title: titleOf(path), path, line: 0 }];
  for (const h of headings(text)) out.push({ kind: 'heading', title: h.text, path, line: h.line - 1 });
  if (isKanban(text)) {
    const starts = [0];
    for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
    const lineOf = off => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= off) lo = m; else hi = m - 1; } return lo; };
    for (const lane of parse(text)) for (const c of lane.cards) {
      const title = withoutDate(c.text);
      if (title) out.push({ kind: 'card', title, path, line: lineOf(c.start), lane: lane.title });
    }
  }
  return out;
}

const bound = c => c === ' ' || c === '-' || c === '_' || c === '/' || c === '.' || c === '#' || c === '(';
const KIND = { note: 6, heading: 3, card: 0 };

// A short query split into pieces, each the start of a later word ("wap": Weather App); the fewest pieces, or 0.
// Table over the word starts only, right to left: best[at][k] = fewest pieces for q from `at` on, from word start k. O(W*q^2).
function starts(hay, q) {
  const W = [];
  for (let j = 0; j < hay.length; j++) if ((j === 0 || bound(hay[j - 1])) && q.includes(hay[j])) W.push(j);
  if (!W.some(j => hay[j] === q[0])) return 0;
  const K = W.length, Q = q.length, row = K + 1, best = new Float64Array((Q + 1) * row).fill(Infinity);
  for (let k = 0; k <= K; k++) best[Q * row + k] = 0;
  // next[k][n]: the first word start at or after W[k] + n.
  const after = p => { let lo = 0, hi = K; while (lo < hi) { const m = (lo + hi) >> 1; if (W[m] < p) lo = m + 1; else hi = m; } return lo; };
  for (let k = K - 1; k >= 0; k--) {
    const j = W[k];
    for (let at = Q - 1; at >= 0; at--) {
      let v = best[at * row + k + 1];
      for (let n = 1; at + n <= Q && hay[j + n - 1] === q[at + n - 1]; n++) v = Math.min(v, 1 + best[(at + n) * row + after(j + n)]);
      best[at * row + k] = v;
    }
  }
  return Number.isFinite(best[0]) ? best[0] : 0;
}

const CAP = 300;

function score(hay, q) {
  if (hay.length > CAP) hay = hay.slice(0, CAP); // a long line can never stall the search
  const i = hay.indexOf(q);
  if (i >= 0) return 200 - Math.min(i, 60) + (i === 0 ? 100 : bound(hay[i - 1]) ? 60 : 0) - hay.length * 0.1;
  // 1 to 4 letters: word starts only, or the matches turn into noise ("wind" in "What's inside").
  if (q.length <= 4) { const n = starts(hay, q); return n ? Math.max(120 - n * 10 - hay.length * 0.1, 0.5) : -1; }
  let pos = 0, prev = -2, s = 0;
  for (let k = 0; k < q.length; k++) {
    const j = hay.indexOf(q[k], pos);
    if (j < 0) return -1;
    s += j === prev + 1 ? 15 : 5 - Math.min(j - pos, 10);
    if (j === 0 || bound(hay[j - 1])) s += 10;
    prev = j; pos = j + 1;
  }
  return Math.max(s - hay.length * 0.1, 0.5);
}

// Fuzzy search: every word of the query has to match the title (letters in order, best when together and at word
// starts; a word of 1 to 4 letters only as one piece or at word starts) or, weaker, the path. The lowercase forms are cached on the entries.
export function rank(entries, query, limit = 50) {
  const qs = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!qs.length) return entries.slice(0, limit);
  const hits = [];
  for (const e of entries) {
    const t = e._t ??= e.title.toLowerCase();
    let total = KIND[e.kind] || 0, ok = true;
    for (const q of qs) {
      let s = score(t, q);
      if (s < 0) { const p = score(e._p ??= e.path.toLowerCase(), q); s = p < 0 ? -1 : p * 0.3; }
      if (s < 0) { ok = false; break; }
      total += s;
    }
    if (ok) hits.push([total, e]);
  }
  hits.sort((a, b) => b[0] - a[0] || a[1].title.length - b[1].title.length);
  return hits.slice(0, limit).map(h => h[1]);
}

const reindex = (g, keep) => {
  const map = new Map(), nodes = [];
  g.nodes.forEach((n, i) => { if (keep(n, i)) { map.set(i, nodes.length); nodes.push(n); } });
  return { nodes, edges: g.edges.filter(([a, b]) => map.has(a) && map.has(b)).map(([a, b]) => [map.get(a), map.get(b)]) };
};

// The link graph of a vault: one node per note, one edge per pair of notes joined by a resolved link
// (either direction, once); `degree` is the number of notes a note is joined to. files: [{path, links: [link text]}].
export function buildGraph(files, ix) {
  const nodes = [], at = new Map();
  for (const f of files) if (/\.md$/i.test(f.path) && !at.has(f.path)) { at.set(f.path, nodes.length); nodes.push({ id: f.path, title: titleOf(f.path), degree: 0 }); }
  const seen = new Set(), edges = [];
  for (const f of files) {
    const a = at.get(f.path);
    if (a == null) continue;
    for (const l of f.links) {
      const t = resolve(ix, l, f.path), b = t == null ? null : at.get(t);
      if (b == null || b === a) continue;
      const key = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
      nodes[a].degree++; nodes[b].degree++;
    }
  }
  return { nodes, edges };
}

export const withoutOrphans = g => reindex(g, n => n.degree > 0);

// The note and the notes within `depth` links of it, in either direction. Empty when the note is not in the graph.
export function localGraph(g, id, depth = 2) {
  const start = g.nodes.findIndex(n => n.id === id);
  if (start < 0) return { nodes: [], edges: [] };
  const adj = g.nodes.map(() => []);
  for (const [a, b] of g.edges) { adj[a].push(b); adj[b].push(a); }
  const dist = new Map([[start, 0]]);
  for (let q = [start]; q.length;) {
    const i = q.shift();
    if (dist.get(i) >= depth) continue;
    for (const j of adj[i]) if (!dist.has(j)) { dist.set(j, dist.get(i) + 1); q.push(j); }
  }
  return reindex(g, (n, i) => dist.has(i));
}
