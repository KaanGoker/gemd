// @ts-check
// Footnotes of a note: `[^label]` references, `[^label]: text` definitions (with indented continuation lines) and
// inline `^[text]` notes. Numbers follow the order of first appearance, like Obsidian. Code (fences and `spans`) and
// the front matter are skipped. Pure and bounded: one pass, at most MAX items, continuation at most 200 lines.

export const MAX = 5000;

/**
 * @typedef {{ label: string, from: number, to: number, n: number }} Ref
 * @typedef {{ from: number, to: number, text: string, n: number }} Inline
 * @typedef {{ label: string, line: number, from: number, labelFrom: number, labelTo: number, to: number, text: string,
 *   n: number | null, firstRef: number | null }} Def
 */

const DEF = /^( {0,3})\[\^([^\]\s]+)\]:[ \t]?/;
const FENCE = /^\s*(```|~~~)/;

/**
 * Offsets of the code spans of one line, as [from, to) pairs: a run of backticks opens a span that the next run of
 * the same length closes.
 * @param {string} s
 * @returns {[number, number][]}
 */
function codeSpans(s) {
  const out = /** @type {[number, number][]} */ ([]);
  let open = -1,
    size = 0;
  for (let i = 0; i < s.length; ) {
    if (s[i] !== '`') {
      i++;
      continue;
    }
    let k = i;
    while (s[k] === '`') k++;
    if (open < 0) {
      open = i;
      size = k - i;
    } else if (k - i === size) {
      out.push([open, k]);
      open = -1;
    }
    i = k;
  }
  return out;
}

/**
 * @param {string} text
 * @returns {{ refs: Ref[], inlines: Inline[], defs: Def[] }}
 */
export function scanFootnotes(text) {
  const ls = text.split('\n'),
    refs = [],
    inlines = [],
    defs = [];
  const starts = [];
  for (let p = 0, i = 0; i < ls.length; i++) {
    starts.push(p);
    p += ls[i].length + 1;
  }
  let i = 0,
    fence = false;
  if (ls[0]?.trimEnd() === '---') {
    let k = 1;
    while (k < ls.length && k < 2002 && !/^(---|\.\.\.)\s*$/.test(ls[k])) k++;
    if (k < ls.length && k < 2002) i = k + 1;
  }
  for (; i < ls.length && refs.length + inlines.length + defs.length < MAX; i++) {
    const l = ls[i];
    if (FENCE.test(l)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const spans = codeSpans(l),
      inCode = (/** @type {number} */ x) => spans.some(([a, b]) => x >= a && x < b);
    const d = DEF.exec(l);
    let from = 0;
    if (d) {
      const parts = [l.slice(d[0].length)];
      let j = i + 1,
        end = i;
      while (j < ls.length && j - i < 200) {
        if (/^(\t| {2,})\S/.test(ls[j])) {
          parts.push(ls[j].trim());
          end = j++;
        } else if (!ls[j].trim() && j + 1 < ls.length && /^(\t| {2,})\S/.test(ls[j + 1])) j++;
        else break;
      }
      defs.push({
        label: d[2],
        line: i,
        from: starts[i],
        labelFrom: starts[i] + d[1].length,
        labelTo: starts[i] + d[0].length,
        to: starts[end] + ls[end].length,
        text: parts.join(' ').trim(),
        n: null,
        firstRef: null,
      });
      from = d[0].length;
    }
    for (const m of l.matchAll(/\[\^([^\]\s]+)\]/g)) {
      if (refs.length >= MAX) break;
      if (m.index < from || inCode(m.index) || l[m.index - 1] === '\\') continue;
      refs.push({ label: m[1], from: starts[i] + m.index, to: starts[i] + m.index + m[0].length, n: 0 });
    }
    for (const m of l.matchAll(/\^\[([^\]\n[]+)\]/g)) {
      if (inlines.length >= MAX) break;
      if (m.index < from || inCode(m.index) || l[m.index - 1] === '\\') continue;
      inlines.push({ from: starts[i] + m.index, to: starts[i] + m.index + m[0].length, text: m[1], n: 0 });
    }
  }
  // Numbers by order of first appearance (references and inline notes together).
  const all = [...refs, ...inlines];
  const order = all.map(r => ({ at: r.from, r })).sort((a, b) => a.at - b.at);
  const num = new Map();
  let next = 1;
  for (const { r } of order) {
    if ('label' in r) {
      if (!num.has(r.label)) num.set(r.label, { n: next++, first: r.from });
      r.n = /** @type {{ n: number }} */ (num.get(r.label)).n;
    } else r.n = next++;
  }
  for (const d of defs) {
    const k = num.get(d.label);
    if (k && d.n === null) {
      d.n = k.n;
      d.firstRef = k.first;
    }
  }
  return { refs, inlines, defs };
}

/**
 * The definition a reference points at (the first one with that label), or undefined.
 * @param {Def[]} defs
 * @param {string} label
 * @returns {Def | undefined}
 */
export const defOf = (defs, label) => defs.find(d => d.label === label);
