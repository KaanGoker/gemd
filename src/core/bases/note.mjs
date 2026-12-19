// @ts-check
// A note as a Base sees it: its file facts, front matter properties, tags and links, read from the note's text.
import { Doc } from '../doc.mjs';
import { readProperties } from '../frontmatter.mjs';
import { WIKI_LINK, codeLines } from '../links.mjs';

/**
 * @typedef {{ path: string, name: string, basename: string, folder: string, ext: string, size: number,
 *   ctime: number, mtime: number, tags: string[], links: { target: string, display?: string }[],
 *   props: Record<string, PropValue> }} BaseNote
 */

const TAG = /(^|[\s(])#([\p{L}\p{N}_/-]*[\p{L}_/-][\p{L}\p{N}_/-]*)/gu;

/**
 * The note record for `path` (vault relative) with its text and file times.
 * @param {{ path: string, text: string, ctime?: number, mtime?: number, size?: number }} f
 * @returns {BaseNote}
 */
export function makeNote({ path, text, ctime = 0, mtime = 0, size }) {
  const slash = path.lastIndexOf('/'),
    name = path.slice(slash + 1),
    dot = name.lastIndexOf('.'),
    props = readProperties(text),
    lines = new Doc(text).ls,
    code = codeLines(lines);
  const tags = new Set();
  const fmTags = props.tags ?? props.tag;
  for (const t of Array.isArray(fmTags) ? fmTags : typeof fmTags === 'string' ? fmTags.split(/[,\s]+/) : [])
    if (typeof t === 'string' && t.trim()) tags.add(t.trim().replace(/^#/, ''));
  const links = [];
  let i = 0;
  if (lines[0]?.trimEnd() === '---') {
    for (i = 1; i < lines.length && !/^(---|\.\.\.)\s*$/.test(lines[i]); i++);
    i++;
  }
  for (; i < lines.length; i++) {
    if (code[i]) continue;
    const l = lines[i].replace(/`[^`]*`/g, '');
    for (const m of l.matchAll(TAG)) tags.add(m[2]);
    for (const m of l.matchAll(WIKI_LINK))
{
      const target = m[2].split('#', 1)[0].trim();
      if (!m[1] && target) links.push({ target, display: m[3] });
    }
  }
  return {
    path,
    name,
    basename: dot > 0 ? name.slice(0, dot) : name,
    folder: slash < 0 ? '' : path.slice(0, slash),
    ext: dot > 0 ? name.slice(dot + 1) : '',
    size: size ?? text.length,
    ctime,
    mtime,
    tags: [...tags],
    links,
    props,
  };
}

/**
 * A lookup for links and file(): a note by vault path (with or without .md), or by its name when that is unique.
 * @param {BaseNote[]} notes
 * @returns {(name: string, from?: string) => BaseNote | null}
 */
export function noteFinder(notes) {
  const byPath = new Map(),
    byName = new Map();
  for (const n of notes) {
    byPath.set(n.path.toLowerCase(), n);
    const k = n.basename.toLowerCase();
    byName.set(k, byName.has(k) ? null : n);
  }
  return name => {
    const k = String(name).trim().replace(/^\/+/, '').toLowerCase();
    return byPath.get(k) || byPath.get(k + '.md') || byName.get(k.replace(/\.md$/, '').split('/').pop()) || null;
  };
}
