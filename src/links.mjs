// Obsidian link helpers shared by the host and the webview: anchors, embedded sections, renames.

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// `Note#Heading` -> ['Note', 'Heading'], `Note#^id` -> ['Note', '^id'], `#Heading` -> ['', 'Heading'].
export function splitLink(link) {
  const i = link.indexOf('#');
  return i < 0 ? [link.trim(), ''] : [link.slice(0, i).trim(), link.slice(i + 1).trim()];
}

const plain = s => s.replace(/[*_`=~[\]]/g, '').trim().toLowerCase();
const HEAD = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;

// Which lines are fenced code, fence lines included: a fence closes only with its own character, at least as long.
export function codeLines(lines) {
  let open = null;
  return lines.map(l => {
    const f = /^\s*(`{3,}|~{3,})(.*)$/.exec(l);
    if (open) { if (f && f[1][0] === open[0] && f[1].length >= open.length && !f[2].trim()) open = null; return true; }
    if (f) open = f[1];
    return !!f;
  });
}

// 0-based line of `Heading` (the last part of `A#B` nests) or `^block` in a note, or -1.
export function findAnchor(text, sub) {
  const lines = text.split('\n'), code = codeLines(lines);
  const want = sub.startsWith('^') ? sub : plain(sub.split('#').filter(Boolean).at(-1) || '');
  return lines.findIndex((l, i) => {
    if (code[i]) return false;
    if (sub.startsWith('^')) return l.trimEnd().endsWith(' ' + want) || l.trim() === want;
    const m = HEAD.exec(l);
    return !!m && plain(m[2]) === want;
  });
}

// What `![[Note]]`, `![[Note#Heading]]` or `![[Note#^id]]` shows: the note without front matter,
// the heading with everything under it up to the next heading of the same or higher level, or the block's line.
export function section(text, sub) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (!sub) {
    if (lines[0] === '---') { const end = lines.indexOf('---', 1); if (end > 0) return lines.slice(end + 1).join('\n').trim(); }
    return text.trim();
  }
  const at = findAnchor(lines.join('\n'), sub);
  if (at < 0) return null;
  if (sub.startsWith('^')) return lines[at].replace(/\s*\^[\w-]+\s*$/, '');
  const level = HEAD.exec(lines[at])[1].length, code = codeLines(lines);
  let end = at + 1;
  for (; end < lines.length; end++) {
    const h = !code[end] && HEAD.exec(lines[end]);
    if (h && h[1].length <= level) break;
  }
  return lines.slice(at, end).join('\n').trim();
}

// Every link to `oldName` written for `newName`: `[[old]]`, `[[old|x]]`, `[[old#h]]`, `![[old]]`, `[[dir/old]]`
// and Markdown links `[x](dir/old.md)`, spaces raw or as %20. Names are without `.md` for notes, with the extension otherwise.
// Returns [text, count].
export function renameLinks(text, oldName, newName, note = true) {
  let n = 0;
  const wiki = new RegExp(`(!?\\[\\[)((?:[^\\]|#^\\n]*/)?)${reEsc(oldName)}(\\.md)?(?=[\\]|#^])`, 'gi');
  const ext = note ? '.md' : '';
  const pairs = [[oldName, newName]];
  if (encodeURI(oldName) !== oldName) pairs.push([encodeURI(oldName), encodeURI(newName)]);
  const mds = pairs.map(([o, nw]) => [new RegExp(`(\\]\\((?:[^)\\s]*/)?)${reEsc(o + ext)}(?=[)#])`, 'gi'), nw]);
  const rename = s => {
    let out = s.replace(wiki, (_, open, dir, ext) => { n++; return open + dir + newName + (ext || ''); });
    for (const [md, nw] of mds) out = out.replace(md, (_, head) => { n++; return head + nw + ext; });
    return out;
  };
  // Fenced code holds no links: runs of lines outside it are rewritten, code lines stay as they are.
  const lines = text.split('\n'), code = codeLines(lines), out = [];
  for (let i = 0, j; i < lines.length; i = j) {
    for (j = i; j < lines.length && code[j] === code[i]; j++);
    const part = lines.slice(i, j).join('\n');
    out.push(code[i] ? part : rename(part));
  }
  return [out.join('\n'), n];
}
