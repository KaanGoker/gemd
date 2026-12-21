// @ts-check
// Obsidian's formatting hotkeys as pure text edits: each returns { changes, from, to } for the new selection.
import { frontMatter } from './frontmatter.mjs';

/**
 * Bold, italic, `%%` comment and the like: wrap the selection in `mark`, or unwrap it when the mark is already there.
 * Stars nest like Obsidian: `*` inside `**bold**` gives `***bold***`, and `**` inside `*italic*` the same.
 * @param {string} text
 * @param {number} from
 * @param {number} to
 * @param {string} mark
 * @returns {SelectionEdit}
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

/**
 * Insert a Markdown link: the selection becomes the text, or the address when it is a URL.
 * @param {string} text
 * @param {number} from
 * @param {number} to
 * @returns {SelectionEdit}
 */
export function link(text, from, to) {
  const sel = text.slice(from, to);
  if (/^https?:\/\/\S+$/.test(sel))
    return { changes: [{ from, to, insert: `[](${sel})` }], from: from + 1, to: from + 1 };
  const at = sel ? from + sel.length + 3 : from + 1;
  return { changes: [{ from, to, insert: `[${sel}]()` }], from: at, to: at };
}

/**
 * Open an empty `[!comment]` callout for a note to the reader (a person or an agent): on the line when it is empty,
 * else under the selection's last line, and below the front matter or code fence the line sits in.
 * Blank lines keep the next paragraph out of the callout.
 * @param {string} text
 * @param {number} from
 * @param {number} to
 * @returns {SelectionEdit}
 */
export function commentCallout(text, from, to) {
  const lines = text.split('\n');
  const lineOf = at => text.slice(0, at).split('\n').length - 1;
  const offset = n => lines.slice(0, n).reduce((sum, l) => sum + l.length + 1, 0);
  const filled = n => n >= 0 && n < lines.length && lines[n].trim() !== '';
  const box = '> [!comment]\n> ';
  // A selection of whole lines ends at the start of the next line; the comment belongs under the last selected one.
  const line = lineOf(to > from && text[to - 1] === '\n' ? to - 1 : to);
  const under = blockEnd(lines, line);
  if (under === line && lineOf(from) === line && !filled(line)) {
    const before = filled(line - 1) ? '\n' : '',
      after = filled(line + 1) ? '\n' : '';
    const start = offset(line),
      at = start + before.length + box.length;
    const changes = [{ from: start, to: start + lines[line].length, insert: before + box + after }];
    return { changes, from: at, to: at };
  }
  const end = offset(under) + lines[under].length,
    after = filled(under + 1) ? '\n' : '';
  const at = end + 2 + box.length;
  return { changes: [{ from: end, to: end, insert: '\n\n' + box + after }], from: at, to: at };
}

/**
 * The closing line of the front matter or code fence that holds `line`, else `line` itself.
 * @param {string[]} lines
 * @param {number} line
 * @returns {number}
 */
function blockEnd(lines, line) {
  const fm = frontMatter({ ls: lines });
  const bodyStart = fm && fm !== 'open' ? fm.end + 1 : 0;
  if (bodyStart && line < bodyStart) return bodyStart - 1;
  let open = -1,
    mark = '';
  for (let i = bodyStart; i < lines.length; i++) {
    const m = /^\s*(`{3,}|~{3,})/.exec(lines[i]);
    if (!m) continue;
    if (open < 0) {
      if (i > line) return line;
      open = i;
      mark = m[1];
    } else if (m[1][0] === mark[0] && m[1].length >= mark.length && lines[i].trim() === m[1]) {
      if (line <= i) return i;
      open = -1;
    }
  }
  return open >= 0 ? lines.length - 1 : line;
}
