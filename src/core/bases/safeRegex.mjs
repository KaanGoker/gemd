// @ts-check
// Regular expressions in a .base file run on the backtracking engine, and the file is untrusted. This is the first
// filter (the host also runs every base in a worker that is stopped when it takes too long), and it is
// conservative: only a plain subset is allowed.
// Allowed: literals, escapes (\d \w \s \. ...), `.`, character classes, anchors (^ $ \b), alternation, groups that
// are NOT repeated (capturing, `(?:...)`, `(?<name>...)`), one quantifier on an atom (`* + ? {n} {n,} {n,m}`, lazy or
// greedy), and flags.
// Refused: any quantifier on a group, lookahead and lookbehind, backreferences, a pattern over 200 characters, and two
// repeated atoms next to each other (only optional or repeated things between them) unless both are plain ASCII
// literals or plain ASCII classes with no character in common (`\d+\d+`, `.*.*`, `a*b?a*`, `\w+\s*` are refused;
// `\d+-\d+` and `[a-c]+[x-z]+` are allowed). Text a pattern runs on is capped at 1,000 characters elsewhere.
import { Unsupported } from './types.mjs';

const QUANT = /^(?:[*+?]|\{\d+(?:,\d*)?\})\??/;
const ESC = { d: '0123456789', n: '\n', t: '\t', r: '\r' };
const WORD = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';

// One escape inside or outside a class as ASCII characters, or null when it is not plain ASCII.
function escapeSet(e) {
  if (e === 'w') return WORD;
  if (Object.hasOwn(ESC, e)) return ESC[e];
  return /^[^A-Za-z0-9]$/.test(e) && e.charCodeAt(0) < 128 ? e : null;
}

/**
 * The ASCII characters an atom matches, or null when that is not plain: no `.`, no negated class, no unicode, no
 * \s \D \W \S \p, nothing outside ASCII.
 * @param {string} atom the atom's source, without its quantifier
 * @param {string} flags
 * @returns {Set<string> | null}
 */
function plainSet(atom, flags) {
  if (/[uvs]/.test(flags)) return null;
  let chars = null;
  if (atom[0] === '\\') chars = escapeSet(atom.slice(1));
  else if (atom[0] === '[') {
    if (atom[1] === '^') return null;
    chars = '';
    const body = atom.slice(1, -1),
      items = [];
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '\\') {
        const set = escapeSet(body[i + 1] ?? '');
        if (set === null) return null;
        items.push(set.length === 1 ? set : [...set]);
        i++;
      } else items.push(body[i]);
    }
    for (let i = 0; i < items.length; i++) {
      if (Array.isArray(items[i])) chars += items[i].join('');
      else if (items[i + 1] === '-' && typeof items[i + 2] === 'string' && items[i + 2].length === 1) {
        const a = items[i].charCodeAt(0),
          b = items[i + 2].charCodeAt(0);
        if (a > b || b > 127) return null;
        for (let c = a; c <= b; c++) chars += String.fromCharCode(c);
        i += 2;
      } else chars += items[i];
    }
  } else if (atom.length === 1 && atom !== '.') chars = atom;
  if (chars === null || [...chars].some(c => c.charCodeAt(0) > 127)) return null;
  const set = new Set(chars);
  if (flags.includes('i')) for (const c of chars) (set.add(c.toLowerCase()), set.add(c.toUpperCase()));
  return set;
}

// Can the two atoms match a character in common? Unless both are plain ASCII, assume they can.
const overlap = (a, b) => !a || !b || [...a].some(c => b.has(c));

/**
 * @param {string} src
 * @param {string} flags
 * @returns {RegExp}
 */
export function safeRegex(src, flags) {
  if (globalThis.process?.env?.GEMD_BASES_TEST_UNSAFE === '1') return new RegExp(src, flags); // tests of the worker
  const no = why => {
    throw new Unsupported(`regular expression not allowed here (${why})`);
  };
  if (src.length > 200) no('longer than 200 characters');
  // A frame is one group (or the whole pattern). `open`: the repeated atoms since the last fixed one (a set, or
  // null for "can match anything"); `hasVar`: a repeated atom is inside; `sure`: the current alternative holds a
  // fixed atom; `nullable`: some alternative of the group holds none, so the group may match nothing.
  const frame = () => ({ open: [], hasVar: false, sure: false, nullable: false });
  const frames = [frame()];
  const top = () => frames.at(-1);
  const addVariable = set => {
    const f = top();
    f.hasVar = true;
    if (f.open.some(o => overlap(o, set))) no('repeated parts that can match the same text');
    f.open.push(set);
  };
  const addFixed = () => {
    top().open = [];
    top().sure = true;
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    let atom = null,
      len = 1;
    if (c === '\\') {
      if (/^\\(?:[1-9]|k<)/.test(src.slice(i))) no('backreference');
      if (/^\\[bB]/.test(src.slice(i))) {
        i += 2;
        continue;
      }
      const long = /^\\(?:[pP]\{[^}]*\}|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|u\{[0-9a-fA-F]+\}|c[A-Za-z])/.exec(src.slice(i));
      len = long ? long[0].length : 2;
      atom = src.slice(i, i + len);
    } else if (c === '[') {
      let j = i + 1;
      while (j < src.length && src[j] !== ']') j += src[j] === '\\' ? 2 : 1;
      if (j >= src.length) no('unclosed class');
      len = j + 1 - i;
      atom = src.slice(i, i + len);
    } else if (c === '(') {
      if (/^\((?:\?=|\?!|\?<=|\?<!)/.test(src.slice(i))) no('lookaround');
      const skip = /^\((?:\?:|\?<[A-Za-z_]\w*>)/.exec(src.slice(i));
      frames.push(frame());
      i += skip ? skip[0].length : 1;
      continue;
    } else if (c === ')') {
      if (frames.length < 2) no('unbalanced )');
      const f = frames.pop();
      if (QUANT.test(src.slice(i + 1))) no('a repeated group');
      if (!f.sure) f.nullable = true;
      i++;
      if (!f.hasVar && !f.nullable) addFixed();
      else addVariable(null);
      continue;
    } else if (c === '|') {
      if (!top().sure) top().nullable = true;
      top().sure = false;
      top().open = [];
      i++;
      continue;
    } else if (c === '^' || c === '$') {
      i++;
      continue;
    } else if (c === '.') atom = '.';
    else if (QUANT.test(src.slice(i)) && c !== '{') no('a quantifier with nothing to repeat');
    else atom = c === '{' && !QUANT.test(src.slice(i)) ? '\\{' : c;
    i += len;
    const q = QUANT.exec(src.slice(i));
    const rep = q ? (q[0].length > 1 ? q[0].replace(/\?$/, '') : q[0]) : '';
    if (q) i += q[0].length;
    if (rep === '' || (/^\{\d+\}$/.test(rep) && rep !== '{0}')) addFixed();
    else addVariable(plainSet(atom, flags));
  }
  if (frames.length !== 1) no('unbalanced (');
  try {
    return new RegExp(src, flags);
  } catch {
    throw new Unsupported('bad regular expression');
  }
}
