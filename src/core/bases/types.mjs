// @ts-check
// The values a Bases expression works with: text, numbers, booleans, lists, objects, dates, durations, links, files.
// Plain JS values stand for the plain types; the classes below are the rest.

/** An expression that cannot be evaluated here (unknown function or syntax); the view shows it as unsupported. */
export class Unsupported extends Error {}

/** An expression that ran out of its step budget. */
export class TooComplex extends Unsupported {
  constructor() {
    super('too complex');
  }
}

export const MAX_TEXT = 100000,
  MAX_LIST = 10000,
  MAX_PATTERN_TEXT = 1000;

/**
 * A value no bigger than the caps (text 100,000 characters, lists 10,000 items); else Unsupported.
 * @param {BValue} v
 * @returns {BValue}
 */
export function capped(v) {
  if ((typeof v === 'string' && v.length > MAX_TEXT) || (Array.isArray(v) && v.length > MAX_LIST))
    throw new Unsupported('result too large');
  return v;
}

export class BDate {
  /**
   * @param {number} t milliseconds since the epoch
   * @param {boolean} [hasTime]
   */
  constructor(t, hasTime = true) {
    this.t = t;
    this.hasTime = hasTime;
  }
}

export class Duration {
  /**
   * @param {number} ms
   * @param {number} [months] calendar months (a year is 12), added by calendar when a date moves
   */
  constructor(ms, months = 0) {
    this.ms = ms;
    this.months = months;
  }
}

export class Link {
  /**
   * @param {string} path
   * @param {string} [display]
   */
  constructor(path, display) {
    this.path = path;
    this.display = display;
  }
}

export class FileObj {
  /** @param {import('./note.mjs').BaseNote} note the note record */
  constructor(note) {
    this.note = note;
  }
}

const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/;

/**
 * A date from `YYYY-MM-DD`, `YYYY-MM-DD HH:mm:ss` or ISO 8601; null for anything else.
 * @param {string} s
 * @returns {BDate | null}
 */
export function parseDate(s) {
  const m = ISO.exec(String(s).trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, se, z] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
  let t;
  if (z) {
    const zone = z === 'Z' || z.length === 6 ? z : z.slice(0, 3) + ':' + z.slice(3);
    t = Date.parse(`${y}-${mo}-${d}T${h}:${mi}:${se || '00'}${zone}`);
  } else t = new Date(+y, +mo - 1, +d, +(h || 0), +(mi || 0), +(se || 0)).getTime();
  return Number.isNaN(t) ? null : new BDate(t, h !== undefined);
}

/**
 * @param {BValue} v
 * @returns {string}
 */
export function typeOf(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return 'list';
  if (v instanceof BDate) return 'date';
  if (v instanceof Duration) return 'duration';
  if (v instanceof Link) return 'link';
  if (v instanceof FileObj) return 'file';
  if (v instanceof RegExp) return 'regexp';
  return typeof v === 'object' ? 'object' : typeof v;
}

const p2 = n => String(n).padStart(2, '0');

/**
 * @param {BDate} d
 * @returns {string}
 */
export function dateText(d) {
  const x = new Date(d.t),
    day = `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`;
  return d.hasTime ? `${day} ${p2(x.getHours())}:${p2(x.getMinutes())}:${p2(x.getSeconds())}` : day;
}

/**
 * The text form of any value (also what a table cell shows). `left` is what may still be written: a list that would
 * come out longer than the text cap stops here, before the text is built, however it is shared inside.
 * @param {BValue} v
 * @param {{ left: number }} [room]
 * @returns {string}
 */
export function toStr(v, room = { left: MAX_TEXT }) {
  switch (typeOf(v)) {
    case 'null':
      return '';
    case 'list': {
      let out = '';
      for (let i = 0; i < v.length; i++) {
        const s = toStr(v[i], room);
        room.left -= s.length + 2;
        if (room.left < 0) throw new Unsupported('result too large');
        out += (i ? ', ' : '') + s;
      }
      return out;
    }
    case 'date':
      return dateText(v);
    case 'duration':
      return `${v.ms}ms`;
    case 'link':
      return v.display || v.path;
    case 'file':
      return v.note.path;
    case 'object':
      return JSON.stringify(v);
    default:
      return String(v);
  }
}

/**
 * @param {BValue} v
 * @returns {boolean}
 */
export function truthy(v) {
  if (v === null || v === undefined || v === false || v === 0 || v === '') return false;
  return !(Array.isArray(v) && v.length === 0);
}

/**
 * -1, 0, 1 for ordering two values; values of different kinds order by kind, empty ones last.
 * @param {BValue} a
 * @param {BValue} b
 * @returns {number}
 */
export function compare(a, b) {
  const ta = typeOf(a),
    tb = typeOf(b);
  if (ta === 'null' || tb === 'null') return ta === tb ? 0 : ta === 'null' ? 1 : -1;
  if (ta === 'date' && tb === 'date') return Math.sign(a.t - b.t);
  if (ta === 'number' && tb === 'number') return Math.sign(a - b);
  if (ta === 'boolean' && tb === 'boolean') return Number(a) - Number(b);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return toStr(a).localeCompare(toStr(b), undefined, { sensitivity: 'base', numeric: true });
}

/**
 * Deep equality. `tick` is called once per value looked at, so a caller can charge for the work; without one, a
 * comparison that looks at more than 50,000 values stops.
 * @param {BValue} a
 * @param {BValue} b
 * @param {() => void} [tick]
 * @returns {boolean}
 */
export function equals(a, b, tick) {
  const seen = { n: 0 };
  const t =
    tick ||
    (() => {
      if (++seen.n > 50000) throw new TooComplex();
    });
  const eq = (x, y) => {
    t();
    if (x === y) return true;
    const tx = typeOf(x),
      ty = typeOf(y);
    if (tx === 'null' || ty === 'null') return tx === ty;
    if (tx !== ty) return false;
    if (tx === 'date') return x.t === y.t;
    if (tx === 'list') return x.length === y.length && x.every((e, i) => eq(e, y[i]));
    return toStr(x) === toStr(y);
  };
  return eq(a, b);
}
