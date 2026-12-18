// @ts-check
// Obsidian's formatting hotkeys as pure text edits: each returns { changes, from, to } for the new selection.

// Bold, italic, comment and the like: wrap the selection in `mark`, or unwrap it when the mark is already there.
// Stars nest like Obsidian: `*` inside `**bold**` gives `***bold***`, and `**` inside `*italic*` the same.
/**
 * @param {string} text
 * @param {any} from
 * @param {any} to
 * @param {string} mark
 * @returns {{ changes: { from: any; to: any; insert: any; }[]; from: any; to: any; }}
 */
export function wrap(text, from, to, mark) {
  const m = mark.length;
  // Is `mark` there in a run of `n` marks on both sides? For stars: italic is an odd run, bold a run of two or more.
  const has = n => (mark === '*' ? n % 2 === 1 : mark === '**' ? n >= 2 : n >= 1);
  const run = (at, step) => {
    let n = 0;
    while (text[at + step * n + (step < 0 ? -1 : 0)] === '*') n++;
    return n;
  };
  const stars = mark === '*' || mark === '**';
  const out = stars
    ? Math.min(run(from, -1), run(to, 1))
    : +(text.slice(Math.max(0, from - m), from) === mark && text.slice(to, to + m) === mark && from >= m);
  if (out && has(out))
    return {
      changes: [
        { from: from - m, to: from, insert: '' },
        { from: to, to: to + m, insert: '' },
      ],
      from: from - m,
      to: to - m,
    };
  const sel = text.slice(from, to);
  let inside = 0;
  if (stars) {
    while (sel[inside] === '*' && sel[sel.length - 1 - inside] === '*' && 2 * inside + 2 <= sel.length) inside++;
  } else inside = +(sel.length >= 2 * m && sel.startsWith(mark) && sel.endsWith(mark));
  if (inside && has(inside))
    return {
      changes: [
        { from, to: from + m, insert: '' },
        { from: to - m, to, insert: '' },
      ],
      from,
      to: to - 2 * m,
    };
  return {
    changes: [
      { from, to: from, insert: mark },
      { from: to, to, insert: mark },
    ],
    from: from + m,
    to: to + m,
  };
}

// Insert a Markdown link: the selection becomes the text, or the address when it is a URL.
/**
 * @param {string} text
 * @param {any} from
 * @param {any} to
 * @returns {{ changes: { from: any; to: any; insert: string; }[]; from: any; to: any; }}
 */
export function link(text, from, to) {
  const sel = text.slice(from, to);
  if (/^https?:\/\/\S+$/.test(sel))
    return { changes: [{ from, to, insert: `[](${sel})` }], from: from + 1, to: from + 1 };
  const at = sel ? from + sel.length + 3 : from + 1;
  return { changes: [{ from, to, insert: `[${sel}]()` }], from: at, to: at };
}
