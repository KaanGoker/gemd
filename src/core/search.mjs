// @ts-check
// Vault search: one entry per note title, heading and Kanban card, ranked by how well a query matches.
import { titleOf } from './navigate.mjs';
import { headings } from './headings.mjs';
import { isKanban, parse, withoutDate } from './kanbanModel.mjs';

/**
 * What the vault search can find in one note: the note itself, its headings and, for a Kanban board, its cards.
 * @param {string} path
 * @param {string} text
 * @returns {SearchEntry[]}
 */
export function searchEntries(path, text) {
  /** @type {SearchEntry[]} */
  const out = [{ kind: 'note', title: titleOf(path), path, line: 0 }];
  for (const h of headings(text)) out.push({ kind: 'heading', title: h.text, path, line: h.line - 1 });
  if (isKanban(text)) {
    const starts = [0];
    for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) starts.push(k + 1);
    const lineOf = off => {
      let lo = 0,
        hi = starts.length - 1;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (starts[m] <= off) lo = m;
        else hi = m - 1;
      }
      return lo;
    };
    for (const lane of parse(text))
      for (const c of lane.cards) {
        const title = withoutDate(c.text);
        if (title) out.push({ kind: 'card', title, path, line: lineOf(c.start), lane: lane.title });
      }
  }
  return out;
}

const bound = c => c === ' ' || c === '-' || c === '_' || c === '/' || c === '.' || c === '#' || c === '(';
const KIND = { note: 6, heading: 3, card: 0 };

// A short query split into pieces, each the start of a later word ("wap": Weather App); the fewest pieces, or 0.
// Table over the word starts only, right to left: best[at][k] = fewest pieces for q from `at` on, from word start k.
// O(W*q^2).
function starts(hay, q) {
  const W = [];
  for (let j = 0; j < hay.length; j++) if ((j === 0 || bound(hay[j - 1])) && q.includes(hay[j])) W.push(j);
  if (!W.some(j => hay[j] === q[0])) return 0;
  const K = W.length,
    Q = q.length,
    row = K + 1,
    best = new Float64Array((Q + 1) * row).fill(Infinity);
  for (let k = 0; k <= K; k++) best[Q * row + k] = 0;
  // next[k][n]: the first word start at or after W[k] + n.
  const after = p => {
    let lo = 0,
      hi = K;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (W[m] < p) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
  for (let k = K - 1; k >= 0; k--) {
    const j = W[k];
    for (let at = Q - 1; at >= 0; at--) {
      let v = best[at * row + k + 1];
      for (let n = 1; at + n <= Q && hay[j + n - 1] === q[at + n - 1]; n++)
        v = Math.min(v, 1 + best[(at + n) * row + after(j + n)]);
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
  if (q.length <= 4) {
    const n = starts(hay, q);
    return n ? Math.max(120 - n * 10 - hay.length * 0.1, 0.5) : -1;
  }
  let pos = 0,
    prev = -2,
    s = 0;
  for (let k = 0; k < q.length; k++) {
    const j = hay.indexOf(q[k], pos);
    if (j < 0) return -1;
    s += j === prev + 1 ? 15 : 5 - Math.min(j - pos, 10);
    if (j === 0 || bound(hay[j - 1])) s += 10;
    prev = j;
    pos = j + 1;
  }
  return Math.max(s - hay.length * 0.1, 0.5);
}

/**
 * Fuzzy search: every word of the query has to match the title (letters in order, best when together and at word
 * starts; a word of 1 to 4 letters only as one piece or at word starts) or, weaker, the path. The lowercase forms are
 * cached on the entries.
 * @param {SearchEntry[]} entries
 * @param {string} query
 * @param {number} [limit=50]
 * @returns {SearchEntry[]}
 */
export function rank(entries, query, limit = 50) {
  const qs = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!qs.length) return entries.slice(0, limit);
  /** @type {[number, SearchEntry][]} */
  const hits = [];
  for (const e of entries) {
    const t = (e._t ??= e.title.toLowerCase());
    let total = KIND[e.kind] || 0,
      ok = true;
    for (const q of qs) {
      let s = score(t, q);
      if (s < 0) {
        const p = score((e._p ??= e.path.toLowerCase()), q);
        s = p < 0 ? -1 : p * 0.3;
      }
      if (s < 0) {
        ok = false;
        break;
      }
      total += s;
    }
    if (ok) hits.push([total, e]);
  }
  hits.sort((a, b) => b[0] - a[0] || a[1].title.length - b[1].title.length);
  return hits.slice(0, limit).map(h => h[1]);
}
