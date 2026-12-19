// @ts-check
// Keyboard moves on a board, as pure functions over a grid of card counts: `grid[r][c]` is how many cards the cell
// at row r, column c holds (a plain board is one row; swim lanes add rows). A position is { r, c, i }, i the card.

/** @typedef {{ r: number, c: number, i: number }} Pos */
/** @typedef {'up' | 'down' | 'left' | 'right'} Dir */

const count = (/** @type {number[][]} */ g, r, c) => g[r]?.[c] ?? 0;

/**
 * Where the arrow key moves focus: the next card up or down (also into the cell above or below), or the nearest
 * non-empty cell to the side, keeping the card index as far as it fits. Same position when there is nowhere to go.
 * @param {number[][]} grid
 * @param {Pos} p
 * @param {Dir} dir
 * @returns {Pos}
 */
export function step(grid, p, dir) {
  if (dir === 'up' || dir === 'down') {
    const d = dir === 'up' ? -1 : 1;
    if (p.i + d >= 0 && p.i + d < count(grid, p.r, p.c)) return { ...p, i: p.i + d };
    for (let r = p.r + d; r >= 0 && r < grid.length; r += d) {
      const n = count(grid, r, p.c);
      if (n) return { r, c: p.c, i: d < 0 ? n - 1 : 0 };
    }
    return p;
  }
  const d = dir === 'left' ? -1 : 1,
    cols = grid[p.r]?.length ?? 0;
  for (let c = p.c + d; c >= 0 && c < cols; c += d) {
    const n = count(grid, p.r, c);
    if (n) return { r: p.r, c, i: Math.min(p.i, n - 1) };
  }
  return p;
}

/**
 * Ctrl+arrow on a plain board: the card goes to the next list (same place, or last) or one place up or down in its
 * list. `before` is the card index (in the target list, before the move) the card goes in front of, null for the end.
 * null when the card cannot go that way.
 * @param {number[]} counts cards per list
 * @param {{ c: number, i: number }} p
 * @param {Dir} dir
 * @returns {{ c: number, before: number | null, focus: { c: number, i: number } } | null}
 */
export function moveTo(counts, p, dir) {
  const n = counts[p.c] ?? 0;
  if (dir === 'up') return p.i > 0 ? { c: p.c, before: p.i - 1, focus: { c: p.c, i: p.i - 1 } } : null;
  if (dir === 'down')
    return p.i < n - 1 ? { c: p.c, before: p.i + 2 < n ? p.i + 2 : null, focus: { c: p.c, i: p.i + 1 } } : null;
  const c = p.c + (dir === 'left' ? -1 : 1);
  if (c < 0 || c >= counts.length) return null;
  const i = Math.min(p.i, counts[c]);
  return { c, before: i < counts[c] ? i : null, focus: { c, i } };
}
