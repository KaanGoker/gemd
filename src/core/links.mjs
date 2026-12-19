// @ts-check
// Obsidian link helpers shared by the host and the webview: anchors, embedded sections, renames.

// The links a note shows: `[[target|alias]]` (an embed with `!`) and `[text](address)`. No part can run across the
// start of another link, so a line of a million brackets is still read in one pass.
export const WIKI_LINK = /(!?)\[\[([^[\]|]+)(?:\|((?:[^[\]]|\[(?!\[))*))?\]\]/g;
export const MD_LINK = /\[([^[\]]+)\]\(((?:[^)\s\]]|\](?!\())+)\)/g;

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * `Note#Heading` -> ['Note', 'Heading'], `Note#^id` -> ['Note', '^id'], `#Heading` -> ['', 'Heading'].
 * @param {string} link
 * @returns {[string, string]}
 */
export function splitLink(link) {
  const i = link.indexOf('#');
  return i < 0 ? [link.trim(), ''] : [link.slice(0, i).trim(), link.slice(i + 1).trim()];
}

const plain = s =>
  s
    .replace(/[*_`=~[\]]/g, '')
    .trim()
    .toLowerCase();
const HEAD = /^ {0,3}(#{1,6})\s+(.*)$/;
// The text of a heading line without its closing `#` marks.
const headText = m => m[2].trimEnd().replace(/(?<!#)#+$/, '');

/**
 * Which lines are fenced code, fence lines included: a fence closes only with its own character, at least as long.
 * @param {string[]} lines
 * @returns {boolean[]}
 */
export function codeLines(lines) {
  let open = null;
  return lines.map(l => {
    const f = /^\s*(`{3,}|~{3,})(.*)$/.exec(l);
    if (open) {
      if (f && f[1][0] === open[0] && f[1].length >= open.length && !f[2].trim()) open = null;
      return true;
    }
    if (f) open = f[1];
    return !!f;
  });
}

// Which lines hold no headings: fenced code, `$$` math blocks, `<!-- -->` and `%%` comment blocks.
// A line is hidden when it starts inside such a block or opens one at its start.
const CLOSE = { $$: '$$', '%%': '%%', '<!--': '-->' };
function scan(s, open) {
  s = s.replace(/`[^`]*`/g, '');
  for (;;) {
    if (open) {
      const k = s.indexOf(CLOSE[open]);
      if (k < 0) return open;
      s = s.slice(k + CLOSE[open].length);
      open = null;
      continue;
    }
    const m = /\$\$|%%|<!--/.exec(s);
    if (!m) return null;
    open = m[0];
    s = s.slice(m.index + m[0].length);
  }
}
/**
 * @param {string[]} lines
 * @returns {boolean[]}
 */
export function hiddenLines(lines) {
  let fence = null,
    block = null;
  return lines.map(l => {
    if (block) {
      block = scan(l, block);
      return true;
    }
    const f = /^\s*(`{3,}|~{3,})(.*)$/.exec(l);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !f[2].trim()) fence = null;
      return true;
    }
    if (f) {
      fence = f[1];
      return true;
    }
    block = scan(l, null);
    return /^\s*(\$\$|%%|<!--)/.test(l);
  });
}

/**
 * Inline code spans as [from, to) offsets: a run of backticks closed by the next run of the same length,
 * within one paragraph. An escaped or unclosed run is no span.
 * @param {string} s
 * @returns {[number, number][]}
 */
export function codeSpans(s) {
  /** @type {[number, number][]} */
  const out = [];
  const runs = [...s.matchAll(/`+/g)];
  for (let i = 0; i < runs.length; i++) {
    const a = runs[i];
    if (s[a.index - 1] === '\\') continue;
    for (let j = i + 1; j < runs.length; j++) {
      if (runs[j][0].length !== a[0].length) continue;
      if (!/\n[ \t]*\n/.test(s.slice(a.index, runs[j].index))) {
        out.push([a.index, runs[j].index + runs[j][0].length]);
        i = j;
      }
      break;
    }
  }
  return out;
}
// `spans` are in order and do not overlap.
const inSpans = (spans, at) => {
  let lo = 0,
    hi = spans.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (spans[m][1] <= at) lo = m + 1;
    else hi = m;
  }
  return lo < spans.length && spans[lo][0] <= at;
};

/**
 * Whether an offset of `text` is code: in a fenced block or an inline code span.
 * @param {string} text
 * @returns {(at: number) => boolean}
 */
export function codeAt(text) {
  const lines = text.split('\n'),
    code = codeLines(lines),
    starts = [];
  lines.reduce((at, l) => (starts.push(at), at + l.length + 1), 0);
  const spans = codeSpans(lines.map((l, i) => (code[i] ? ' '.repeat(l.length) : l)).join('\n'));
  const line = at => {
    let lo = 0,
      hi = starts.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (starts[m] <= at) lo = m;
      else hi = m - 1;
    }
    return lo;
  };
  return at => code[line(at)] || inSpans(spans, at);
}

/**
 * 0-based line of `Heading` (the last part of `A#B` nests) or `^block` in a note, or -1.
 * @param {string} text
 * @param {string} sub
 * @returns {number}
 */
export function findAnchor(text, sub) {
  const lines = text.split('\n'),
    code = hiddenLines(lines);
  const want = sub.startsWith('^') ? sub : plain(sub.split('#').filter(Boolean).at(-1) || '');
  return lines.findIndex((l, i) => {
    if (code[i]) return false;
    if (sub.startsWith('^')) return l.trimEnd().endsWith(' ' + want) || l.trim() === want;
    const m = HEAD.exec(l);
    return !!m && plain(headText(m)) === want;
  });
}

/**
 * What `![[Note]]`, `![[Note#Heading]]` or `![[Note#^id]]` shows: the note without front matter,
 * the heading with everything under it up to the next heading of the same or higher level, or the block's line.
 * @param {string} text
 * @param {string} sub
 * @returns {string | null}
 */
export function section(text, sub) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!sub) {
    if (lines[0] === '---') {
      const end = lines.indexOf('---', 1);
      if (end > 0)
        return lines
          .slice(end + 1)
          .join('\n')
          .trim();
    }
    return text.trim();
  }
  const at = findAnchor(lines.join('\n'), sub);
  if (at < 0) return null;
  if (sub.startsWith('^')) return lines[at].replace(/\s*\^[\w-]+\s*$/, '');
  const level = HEAD.exec(lines[at])[1].length,
    code = hiddenLines(lines);
  let end = at + 1;
  for (; end < lines.length; end++) {
    const h = !code[end] && HEAD.exec(lines[end]);
    if (h && h[1].length <= level) break;
  }
  return lines.slice(at, end).join('\n').trim();
}

/**
 * Every link to `oldName` written for `newName`: `[[old]]`, `[[old|x]]`, `[[old#h]]`, `![[old]]`, `[[dir/old]]`
 * and Markdown links `[x](dir/old.md)`, spaces raw or as %20. Names are without `.md` for notes, with the extension
 * otherwise. Returns [text, count].
 * @param {string} text
 * @param {string} oldName
 * @param {string} newName
 * @param {boolean} [note=true]
 * @returns {[string, number]}
 */
export function renameLinks(text, oldName, newName, note = true) {
  let n = 0;
  const wiki = new RegExp(`(!?\\[\\[)((?:[^\\]|#^\\n]*/)?)${reEsc(oldName)}(\\.md)?(?=[\\]|#^])`, 'gi');
  const ext = note ? '.md' : '';
  const pairs = [[oldName, newName]];
  if (encodeURI(oldName) !== oldName) pairs.push([encodeURI(oldName), encodeURI(newName)]);
  const mds = pairs.map(([o, nw]) => [new RegExp(`(\\]\\((?:[^)\\s]*/)?)${reEsc(o + ext)}(?=[)#])`, 'gi'), nw]);
  // Inline code holds no links either; renames never add or remove backticks, so spans are found again after each pass.
  const rename = s => {
    let spans = codeSpans(s);
    let out = s.replace(wiki, (all, open, dir, ext, at) => {
      if (inSpans(spans, at)) return all;
      n++;
      return open + dir + newName + (ext || '');
    });
    for (const [md, nw] of mds) {
      spans = codeSpans(out);
      out = out.replace(md, (all, head, at) => {
        if (inSpans(spans, at)) return all;
        n++;
        return head + nw + ext;
      });
    }
    return out;
  };
  // Fenced code holds no links: runs of lines outside it are rewritten, code lines stay as they are.
  const lines = text.split('\n'),
    code = codeLines(lines),
    out = [];
  for (let i = 0, j; i < lines.length; i = j) {
    for (j = i; j < lines.length && code[j] === code[i]; j++);
    const part = lines.slice(i, j).join('\n');
    out.push(code[i] ? part : rename(part));
  }
  return [out.join('\n'), n];
}
