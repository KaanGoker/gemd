// @ts-check
// Dates and durations: the date functions, date arithmetic, Moment-style `format`, `relative`.
import { BDate, Duration, Unsupported, parseDate } from './types.mjs';

const DAY = 864e5;
const UNITS = {
  y: [0, 12],
  year: [0, 12],
  M: [0, 1],
  month: [0, 1],
  w: [7 * DAY, 0],
  week: [7 * DAY, 0],
  d: [DAY, 0],
  day: [DAY, 0],
  h: [36e5, 0],
  hour: [36e5, 0],
  m: [6e4, 0],
  minute: [6e4, 0],
  min: [6e4, 0],
  s: [1e3, 0],
  second: [1e3, 0],
  sec: [1e3, 0],
};

/**
 * "1d", "2 weeks", "1 year 3 months", "-1h" as a duration.
 * @param {string} s
 * @returns {Duration}
 */
export function parseDuration(s) {
  const re = /([+-]?\d+(?:\.\d+)?)\s*([A-Za-z]+)/g;
  let ms = 0,
    months = 0,
    m,
    n = 0;
  while ((m = re.exec(s))) {
    const key = UNITS[m[2]] ? m[2] : m[2].replace(/s$/, '');
    const u = UNITS[key];
    if (!u) throw new Unsupported(`duration unit "${m[2]}"`);
    ms += u[0] * +m[1];
    months += u[1] * +m[1];
    n++;
  }
  if (!n || s.replace(re, '').trim()) throw new Unsupported(`duration "${s}"`);
  return new Duration(ms, months);
}

/**
 * A date moved by a duration (negative `sign` goes back); months move by calendar.
 * @param {BDate} d
 * @param {Duration} dur
 * @param {number} sign
 * @returns {BDate}
 */
export function shift(d, dur, sign) {
  const x = new Date(d.t);
  if (dur.months) x.setMonth(x.getMonth() + sign * dur.months);
  return new BDate(x.getTime() + sign * dur.ms, d.hasTime || dur.ms % DAY !== 0);
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const p2 = n => String(n).padStart(2, '0');

/**
 * Moment.js format tokens (the common ones); text in [brackets] stays as written.
 * @param {BDate} d
 * @param {string} fmt
 * @returns {string}
 */
export function formatDate(d, fmt) {
  const x = new Date(d.t),
    h12 = x.getHours() % 12 || 12;
  const map = {
    YYYY: x.getFullYear(),
    YY: p2(x.getFullYear() % 100),
    MMMM: MONTHS[x.getMonth()],
    MMM: MONTHS[x.getMonth()].slice(0, 3),
    MM: p2(x.getMonth() + 1),
    M: x.getMonth() + 1,
    DD: p2(x.getDate()),
    D: x.getDate(),
    dddd: DAYS[x.getDay()],
    ddd: DAYS[x.getDay()].slice(0, 3),
    HH: p2(x.getHours()),
    H: x.getHours(),
    hh: p2(h12),
    h: h12,
    mm: p2(x.getMinutes()),
    m: x.getMinutes(),
    ss: p2(x.getSeconds()),
    s: x.getSeconds(),
    A: x.getHours() < 12 ? 'AM' : 'PM',
    a: x.getHours() < 12 ? 'am' : 'pm',
  };
  return fmt.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|m|ss|s|A|a/g, (t, lit) =>
    lit !== undefined ? lit : String(map[t]),
  );
}

/**
 * "3 days ago", "in 2 hours": the date against now.
 * @param {BDate} d
 * @param {number} now
 * @returns {string}
 */
export function relative(d, now) {
  const diff = d.t - now,
    a = Math.abs(diff);
  /** @type {[number, string][]} */
  const steps = [
    [365 * DAY, 'year'],
    [30 * DAY, 'month'],
    [DAY, 'day'],
    [36e5, 'hour'],
    [6e4, 'minute'],
  ];
  for (const [size, name] of steps)
    if (a >= size) {
      const n = Math.round(a / size);
      return diff < 0 ? `${n} ${name}${n > 1 ? 's' : ''} ago` : `in ${n} ${name}${n > 1 ? 's' : ''}`;
    }
  return 'just now';
}

/** @param {BDate} d */
export const startOfDay = d => {
  const x = new Date(d.t);
  return new BDate(new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), false);
};

// The functions of the date type, and the fields of date and duration values.
export const dateMethods = {
  date: self => startOfDay(self),
  format: (self, [f]) => formatDate(self, String(f)),
  time: self => formatDate(self, 'HH:mm:ss'),
  relative: (self, _a, ctx) => relative(self, ctx.now),
  isEmpty: () => false,
};

/**
 * @param {BDate} d
 * @param {string} name
 * @returns {number | undefined}
 */
export function dateField(d, name) {
  const x = new Date(d.t);
  const f = {
    year: x.getFullYear(),
    month: x.getMonth() + 1,
    day: x.getDate(),
    hour: x.getHours(),
    minute: x.getMinutes(),
    second: x.getSeconds(),
    millisecond: x.getMilliseconds(),
  };
  return Object.hasOwn(f, name) ? f[name] : undefined;
}

/**
 * @param {Duration} d
 * @param {string} name
 * @returns {number | undefined}
 */
export function durationField(d, name) {
  const ms = d.ms + d.months * 30 * DAY;
  const f = { days: ms / DAY, hours: ms / 36e5, minutes: ms / 6e4, seconds: ms / 1e3, milliseconds: ms };
  return Object.hasOwn(f, name) ? f[name] : undefined;
}

export { parseDate };
