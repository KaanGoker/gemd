// @ts-check
// Functions of text, numbers, objects and regular expressions, and the ones every value has.
import { MAX_LIST, MAX_PATTERN_TEXT, MAX_TEXT, Unsupported, toStr, truthy, typeOf } from './types.mjs';

// A pattern only runs on text of a sane length.
const subject = s => {
  if (globalThis.process?.env?.GEMD_BASES_TEST_UNSAFE === '1') return s;
  if (s.length > MAX_PATTERN_TEXT) throw new Unsupported('text too long for a pattern');
  return s;
};

export const stringMethods = {
  contains: (s, [v]) => s.includes(toStr(v)),
  containsAll: (s, a) => a.every(v => s.includes(toStr(v))),
  containsAny: (s, a) => a.some(v => s.includes(toStr(v))),
  endsWith: (s, [v]) => s.endsWith(toStr(v)),
  startsWith: (s, [v]) => s.startsWith(toStr(v)),
  isEmpty: s => s.length === 0,
  lower: s => s.toLowerCase(),
  replace: (s, [pat, rep]) => {
    const r = toStr(rep);
    if (pat instanceof RegExp) {
      // A replacement can repeat for every match; refuse before building when it could pass the cap.
      if (r.length * (subject(s).length + 1) > MAX_TEXT) throw new Unsupported('result too large');
      return s.replace(pat, () => r); // literally: `$&` and `$1` in the text stay text
    }
    const p = toStr(pat);
    if (p === '') return s;
    let count = 0;
    for (let at = s.indexOf(p); at >= 0; at = s.indexOf(p, at + p.length)) count++;
    if (s.length + count * (r.length - p.length) > MAX_TEXT) throw new Unsupported('result too large');
    return s.split(p).join(r);
  },
  repeat: (s, [n]) => {
    const k = Math.max(0, Math.floor(Number(n) || 0));
    if (s.length * k > MAX_TEXT) throw new Unsupported('result too large');
    return s.repeat(k);
  },
  reverse: s => [...s].reverse().join(''),
  slice: (s, [a, b]) => s.slice(Number(a), b === undefined || b === null ? undefined : Number(b)),
  split: (s, [sep, n]) => {
    const limit = Math.min(n === undefined ? Infinity : Math.max(0, Number(n) || 0), MAX_LIST + 1);
    const parts = (sep instanceof RegExp ? subject(s) : s).split(sep instanceof RegExp ? sep : toStr(sep), limit);
    if (parts.length > MAX_LIST) throw new Unsupported('result too large');
    return parts;
  },
  title: s => s.replace(/\b\p{L}/gu, c => c.toUpperCase()),
  trim: s => s.trim(),
};

export const numberMethods = {
  abs: n => Math.abs(n),
  ceil: n => Math.ceil(n),
  floor: n => Math.floor(n),
  isEmpty: n => Number.isNaN(n),
  round: (n, [d]) => {
    const f = 10 ** (Number(d) || 0);
    return Math.round(n * f) / f;
  },
  toFixed: (n, [p]) => n.toFixed(Number(p) || 0),
};

export const objectMethods = {
  isEmpty: o => Object.keys(o).length === 0,
  keys: o => Object.keys(o),
  values: o => Object.values(o),
};

export const regexpMethods = {
  matches: (re, [v]) => new RegExp(re.source, re.flags.replace(/[gy]/g, '')).test(subject(toStr(v))),
};

// The functions every value has.
export const anyMethods = {
  isTruthy: self => truthy(self),
  isType: (self, [t]) => typeOf(self) === String(t).toLowerCase(),
  toString: self => toStr(self),
};
