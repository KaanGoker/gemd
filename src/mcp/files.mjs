// @ts-check
// Safe access to the files of the vault: the notes in it, a path that must stay inside it, a note by name.
// Paths are vault-relative with `/`; anything outside the vault (`..`, a symlink out) is refused.
import { lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { splitLink } from '../core/links.mjs';

export class ToolError extends Error {}

/**
 * @param {any} msg
 * @returns {never}
 */
export const fail = msg => {
  throw new ToolError(msg);
};

const SKIP = new Set(['node_modules', 'venv', '.venv', '__pycache__', 'site-packages']);

// Every `.md` file under the root, vault-relative, sorted; dot folders (.obsidian, .git, .trash) and symlinks are
// skipped.
/**
 * @param {string} root
 * @param {string} [dir='']
 * @returns {any}
 */
export function notes(root, dir = '') {
  let entries;
  try {
    entries = readdirSync(join(root, dir), { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const rel = dir ? `${dir}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...notes(root, rel));
    else if (e.isFile() && /\.md$/i.test(e.name)) out.push(rel);
  }
  return out;
}

const within = (root, abs) => {
  const r = relative(root, abs);
  return r !== '..' && !r.startsWith('..' + sep) && !isAbsolute(r);
};

// The real path of `abs`, or when it does not exist yet, of its nearest existing parent folder.
// Fails closed: a dangling symlink, a loop or an unreadable folder is an error, never a skipped check.
function realOrParent(abs) {
  for (let d = abs; ; d = dirname(d)) {
    let st = null;
    try {
      st = lstatSync(d);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (st) return realpathSync(d);
    if (dirname(d) === d) return d;
  }
}

// The absolute path of `p` inside the vault; anything outside (`..`, an absolute path elsewhere, a symlink out,
// also one that points nowhere yet) is refused.
/**
 * @param {string} root
 * @param {any} p
 * @returns {string}
 */
export function locate(root, p) {
  const abs = resolve(root, p);
  if (!within(root, abs)) fail(`${p} is outside the vault`);
  let real;
  try {
    real = realOrParent(abs);
  } catch {
    fail(`${p} is outside the vault, or leads through a broken symlink or an unreadable folder`);
  }
  if (!within(realpathSync(root), real)) fail(`${p} is outside the vault`);
  return abs;
}

const isFile = abs => {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
};

/**
 * @param {string} root
 * @param {any} abs
 * @returns {string}
 */
export const rel = (root, abs) => relative(root, abs).split(sep).join('/');

// A note by vault path (`Boards/Project Board.md`), path without `.md`, or Obsidian name (`Research`,
// `[[Research#Goal|x]]`). Returns {path, abs, sub} with the `#heading` part, if any, in sub.
/**
 * @param {string} root
 * @param {any} ref
 * @returns {{ path: any; abs: string; sub: any; }}
 */
export function findNote(root, ref) {
  if (typeof ref !== 'string' || !ref.trim()) fail('A note path is required.');
  const [file, sub] = splitLink(
    ref
      .trim()
      .replace(/^!?\[\[|\]\]$/g, '')
      .split('|')[0],
  );
  if (!file) fail('A note path is required.');
  const want = /\.md$/i.test(file) ? file : file + '.md';
  const abs = locate(root, want);
  if (isFile(abs)) return { path: rel(root, abs), abs, sub };
  // Obsidian style: the name anywhere in the vault, shortest path wins.
  const low = want.toLowerCase().replace(/^\.?\//, '');
  const hit = notes(root)
    .filter(n => n.toLowerCase() === low || n.toLowerCase().endsWith('/' + low))
    .sort((a, b) => a.length - b.length)[0];
  if (!hit) fail(`No note named ${file}. Use search_notes to find it.`);
  return { path: hit, abs: join(root, hit), sub };
}

/**
 * @param {any} abs
 * @returns {string}
 */
export const read = abs => readFileSync(abs, 'utf8');

/**
 * @param {any} s
 * @param {number} [n=200]
 * @returns {any}
 */
export const clip = (s, n = 200) => (s.length > n ? s.slice(0, n - 3) + '...' : s);
