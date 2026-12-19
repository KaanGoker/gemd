// @ts-check
// The first line of an Obsidian callout: `> [!note]`, `> [!note]- Title` (starts closed), `> [!note]+ Title` (starts
// open, can fold). Pure; the live preview draws the fold arrow and hides the body of a closed callout.

const HEAD = /^>\s*\[!(\w+)\]([+-]?)[ \t]*(.*)$/;

/**
 * @param {string} line
 * @returns {{ type: string, fold: '' | '+' | '-', title: string, marker: number } | null}
 *   `marker`: how many characters the fold sign takes after `]` (0 or 1)
 */
export function calloutHead(line) {
  const m = HEAD.exec(line);
  if (!m) return null;
  return { type: m[1], fold: /** @type {'' | '+' | '-'} */ (m[2]), title: m[3], marker: m[2].length };
}

/**
 * Is the callout closed right now? The sign sets the start; `flipped` says the reader toggled it in this view.
 * @param {string} fold
 * @param {boolean} flipped
 * @returns {boolean}
 */
export const isClosed = (fold, flipped) => (fold === '-') !== flipped && fold !== '';
