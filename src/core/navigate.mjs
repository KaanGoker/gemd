// @ts-check
// Reading links in a note: where they sit, the line around one, plain mentions of a title and turning one into a link.
import { linkTargets, makeLink } from './vault.mjs';
import { codeAt } from './links.mjs';

const ELLIPSIS = String.fromCharCode(0x2026);
const base = p => p.slice(p.lastIndexOf('/') + 1);
export const titleOf = p => base(p).replace(/\.md$/i, '');

/**
 * Every internal link of one line with its whole span (`[[a|b]]`, `![[a]]`, `[t](a.md)`), not only the path part.
 * @param {string} line
 * @returns {{ path: string; from: number; to: number; }[]}
 */
export function linkSpans(line) {
  return linkTargets(line).map(l => {
    const to = l.md ? line.indexOf(')', l.to) + 1 : line.indexOf(']]', l.to) + 2;
    return { path: l.path, from: l.index, to: to > l.to ? to : l.to };
  });
}

/**
 * The text to show for a link on `line` (the span from..to): the line without its list or quote marker, or the sentence
 * with the link when the line is long, cut around the link when even that is long. `hl` is the span inside `text`.
 * @param {string} line
 * @param {number} from
 * @param {number} to
 * @param {number} [max=150]
 * @returns {{ text: string; hl: [number, number]; }}
 */
export function snippet(line, from, to, max = 150) {
  const lead = /^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[.\]\s+)?|>+\s?)?/.exec(line)[0].length;
  let s = Math.min(lead, from),
    e = Math.max(line.trimEnd().length, to);
  if (e - s > max) {
    let m,
      last = s;
    const before = /[.!?]["')\]]?\s+/g,
      head = line.slice(s, from);
    while ((m = before.exec(head))) last = s + m.index + m[0].length;
    s = last;
    const after = /[.!?]["')\]]?(?=\s|$)/.exec(line.slice(to));
    if (after) e = Math.min(e, to + after.index + after[0].length);
  }
  let left = '',
    right = '';
  if (e - s > max) {
    const budget = Math.max(0, max - (to - from)),
      before = Math.min(from - s, budget >> 1, 10),
      after = Math.min(e - to, budget - before);
    const a = from - Math.min(from - s, budget - after),
      b = to + after;
    if (a > s) left = ELLIPSIS;
    if (b < e) right = ELLIPSIS;
    s = a;
    e = b;
  }
  return { text: left + line.slice(s, e) + right, hl: [left.length + from - s, left.length + to - s] };
}

const wordChar = c => !!c && /[\p{L}\p{N}_]/u.test(c);

/**
 * Where `title` stands as plain text in a note: not in a link, code, URL, tag or the front matter; whole words only.
 * Lines are 0-based, `from` and `to` a character span.
 * @param {string} text
 * @param {string} title
 * @param {number} [min=3]
 * @returns {{ line: number; from: number; to: number }[]}
 */
export function mentions(text, title, min = 3) {
  /** @type {{ line: number; from: number; to: number }[]} */
  const out = [];
  const t = title.trim().toLowerCase();
  if (t.length < min || !text.toLowerCase().includes(t)) return out;
  const lines = text.split('\n'),
    isCode = codeAt(text);
  let at = 0,
    i = 0;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end > 0) {
      for (; i <= end; i++) at += lines[i].length + 1;
    }
  }
  for (; i < lines.length; at += lines[i].length + 1, i++) {
    const line = lines[i],
      low = line.toLowerCase();
    if (!low.includes(t)) continue;
    const spans = linkSpans(line);
    let sp = 0; // links and mentions both come in order
    for (let k = low.indexOf(t); k >= 0; k = low.indexOf(t, k + 1)) {
      const end = k + t.length;
      if (wordChar(line[k - 1]) || wordChar(line[end]) || '#[/@'.includes(line[k - 1] || ' ')) continue;
      while (sp < spans.length && spans[sp].to <= k) sp++;
      if ((sp < spans.length && end > spans[sp].from) || isCode(at + k)) continue;
      let a = k;
      while (a > 0 && k - a < 2000 && !/\s/.test(line[a - 1])) a--;
      const word = line.slice(a, k) + /^\S*/.exec(line.slice(k, k + 2000))[0];
      if (/:\/\//.test(word) || /^www\./i.test(word)) continue;
      out.push({ line: i, from: k, to: end });
    }
  }
  return out;
}

/**
 * The range edit that turns one mention into a link: `[[Title]]`, or `[[Title|mention]]` when the words differ.
 * @param {import("./vault.mjs").VaultIndex} ix
 * @param {string} line
 * @param {{ from: number, to: number }} span the mention in `line`
 * @param {string} target
 * @param {string} source
 * @param {{ format?: string, markdown?: boolean, sub?: string, embed?: boolean }} [opts] as for `makeLink`
 * @returns {Change}
 */
export function linkItEdit(ix, line, { from, to }, target, source, opts = {}) {
  return { from, to, insert: makeLink(ix, target, source, { ...opts, alias: line.slice(from, to) }) };
}
