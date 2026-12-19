// @ts-check
// Small pieces the live preview shares: the hide decoration, image and code names, the front matter end.
import { Decoration } from '@codemirror/view';

export const hide = Decoration.replace({});

export const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

export const CODE = new Set(['FencedCode', 'CodeBlock']);

/**
 * @param {import("@codemirror/state").Text} doc
 * @returns {number}
 */
export function frontMatterEnd(doc) {
  if (doc.line(1).text !== '---') return 0;
  for (let n = 2; n <= doc.lines; n++) if (doc.line(n).text === '---') return doc.line(n).to;
  return 0;
}
