// @ts-check
// The note outline: ATX headings outside front matter, fenced code, math blocks and comments, nested by level.
import { hiddenLines } from './links.mjs';

const trimBlanks = s => {
  let n = s.length;
  while (n && (s[n - 1] === ' ' || s[n - 1] === '\t')) n--;
  return s.slice(0, n);
};

/**
 * `## Text ##` as { level, text }, without the closing marks (those need a blank before them); null for other lines.
 * @param {string} line
 * @returns {{ level: number, text: string } | null}
 */
export function headingLine(line) {
  const m = /^ {0,3}(#{1,6})[ \t]+(.*)$/.exec(line);
  if (!m) return null;
  const text = trimBlanks(m[2]);
  let n = text.length;
  while (n && text[n - 1] === '#') n--;
  const closed = n > 0 && n < text.length && /[ \t]/.test(text[n - 1]);
  return { level: m[1].length, text: closed ? trimBlanks(text.slice(0, n)) : text };
}

/**
 * @param {string} text
 * @returns {Heading[]}
 */
export function headings(text) {
  const lines = text.split('\n'),
    out = [];
  let n = 0;
  if (lines[0] === '---') {
    n = lines.indexOf('---', 1) + 1;
    if (!n) n = 0;
  }
  const hidden = hiddenLines(lines.slice(n)),
    first = n;
  for (; n < lines.length; n++) {
    if (hidden[n - first]) continue;
    const l = lines[n],
      h = headingLine(l);
    if (h && h.text) out.push({ ...h, line: n + 1 });
  }
  return out;
}

/**
 * @param {Heading[]} list
 * @returns {OutlineNode[]}
 */
export function outlineTree(list) {
  const root = { level: 0, children: [] },
    stack = [root];
  for (const h of list) {
    while (stack.at(-1).level >= h.level) stack.pop();
    const node = { ...h, children: [] };
    stack.at(-1).children.push(node);
    stack.push(node);
  }
  return root.children;
}
