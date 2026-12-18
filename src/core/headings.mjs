// @ts-check
// The note outline: ATX headings outside front matter, fenced code, math blocks and comments, nested by level.
import { hiddenLines } from './links.mjs';

/**
 * @param {string} text
 * @returns {{ level: number; text: string; line: number; }[]}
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
      h = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(l);
    if (h && h[2]) out.push({ level: h[1].length, text: h[2], line: n + 1 });
  }
  return out;
}

/**
 * @param {any} list
 * @returns {any[]}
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
