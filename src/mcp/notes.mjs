// @ts-check
// The note tools: search the notes, read a note or one heading of it, the backlinks of a note.
import { clip, fail, findNote, locate, notes, read, rel } from './files.mjs';
import { join, posix } from 'node:path';
import { section } from '../core/links.mjs';
import { hiddenText } from './hiddenText.mjs';
import { headings } from '../core/headings.mjs';

/**
 * @param {string} root
 * @param {{ query?: string, limit?: number, folder?: string }} [options]
 * @returns {{ query: string; results: { path: string; line: number | null; snippet: string; match: string }[];
 *   more: boolean }}
 */
export function searchNotes(root, { query, limit = 20, folder } = {}) {
  const terms = String(query ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) fail('query is empty.');
  const max = Math.min(Math.max(1, Math.floor(Number(limit)) || 20), 100);
  const pre = folder ? rel(root, locate(root, folder)).replace(/\/?$/, '/') : '';
  const all = notes(root).filter(n => !pre || pre === '/' || n.startsWith(pre));
  const has = s => {
    const l = s.toLowerCase();
    return terms.every(t => l.includes(t));
  };
  const results = [];
  let more = false;
  const add = r => {
    if (results.length < max) results.push(r);
    else more = true;
  };
  for (const n of all)
    if (has(posix.basename(n, '.md'))) add({ path: n, line: null, snippet: posix.basename(n, '.md'), match: 'title' });
  for (const n of all) {
    if (more) break;
    let lines;
    try {
      lines = read(join(root, n)).split(/\r?\n/);
    } catch {
      continue;
    }
    lines.forEach((l, i) => {
      if (has(l)) add({ path: n, line: i + 1, snippet: clip(l.trim()), match: 'text' });
    });
  }
  return { query: String(query), results, more };
}

/**
 * @param {string} root
 * @param {{ path?: unknown, heading?: string }} [options]
 * @returns {Record<string, unknown>}
 */
export function readNote(root, { path, heading } = {}) {
  const note = findNote(root, path);
  const text = read(note.abs);
  const sub = (heading ?? note.sub ?? '').trim().replace(/^#+\s*/, '');
  if (!sub) return { path: note.path, content: text, ...hiddenText(text) };
  const part = section(text, sub);
  if (part === null) {
    const list = headings(text.replace(/\r\n/g, '\n')).map(h => h.text);
    fail(`No heading "${sub}" in ${note.path}. Headings: ${list.join(', ') || 'none'}.`);
  }
  return { path: note.path, heading: sub, content: part, ...hiddenText(part) };
}

const WIKI = /\[\[([^[\]|#^\n]+)(?:[#^][^[\]|\n]*)?(?:\|(?:[^[\]\n]|\[(?!\[))*)?\]\]/g;

const MD = /\]\(((?:[^)\s\]#]|\](?!\())+\.md)(?:#(?:[^)\s\]]|\](?!\())*)?\)/gi;

const decode = s => {
  try {
    return decodeURI(s);
  } catch {
    return s;
  }
};

/**
 * Notes that link to `path`, with the line of each link (wikilinks, embeds and Markdown links).
 * shortcut: a bare `[[Name]]` counts even when another note of the same name is closer to the linking note.
 * @param {string} root
 * @param {{ path?: unknown }} [options]
 * @returns {{ path: string; backlinks: { path: string; line: number; text: string }[]; }}
 */
export function backlinks(root, { path } = {}) {
  const target = findNote(root, path).path,
    noExt = target.replace(/\.md$/i, '').toLowerCase();
  const links = name => {
    const l = name
      .trim()
      .replace(/\.md$/i, '')
      .replace(/^\.?\//, '')
      .toLowerCase();
    return !!l && (l === noExt || noExt.endsWith('/' + l));
  };
  const out = [];
  for (const n of notes(root)) {
    if (n === target) continue;
    let lines;
    try {
      lines = read(join(root, n)).split(/\r?\n/);
    } catch {
      continue;
    }
    lines.forEach((line, i) => {
      const wiki = [...line.matchAll(WIKI)].some(m => links(m[1]));
      const md =
        !wiki &&
        [...line.matchAll(MD)].some(m => {
          const href = decode(m[1]);
          return (
            !/^[a-z][\w+.-]*:/i.test(href) &&
            posix.normalize(posix.join(posix.dirname(n), href)).toLowerCase() === target.toLowerCase()
          );
        });
      if (wiki || md) out.push({ path: n, line: i + 1, text: clip(line.trim()) });
    });
  }
  return { path: target, backlinks: out };
}
