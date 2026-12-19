// @ts-check
// Obsidian's moment-style date formats, and what uses them: the daily note name and the template fields.
import { inVault, newNoteFolders } from './vault.mjs';

// moment.js formatting for the tokens Obsidian users write in daily note and template formats (English names).
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n, w = 2) => String(n).padStart(w, '0');
const ord = n => n + (Math.floor((n % 100) / 10) === 1 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

const dayOfYear = d =>
  Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / 864e5) + 1;

// moment's weekOfYear: weeks start on `dow`, week 1 holds day `doy` of January (ISO 1/4, English locale 0/6).
const firstWeek = (y, dow, doy) => {
  const fwd = 7 + dow - doy;
  return -((7 + new Date(Date.UTC(y, 0, fwd)).getUTCDay() - dow) % 7) + fwd - 1;
};

const weeksIn = (y, dow, doy) => ((leap(y) ? 366 : 365) - firstWeek(y, dow, doy) + firstWeek(y + 1, dow, doy)) / 7;

function week(d, dow, doy) {
  const y = d.getFullYear(),
    w = Math.floor((dayOfYear(d) - firstWeek(y, dow, doy) - 1) / 7) + 1;
  if (w < 1) return [w + weeksIn(y - 1, dow, doy), y - 1];
  if (w > weeksIn(y, dow, doy)) return [w - weeksIn(y, dow, doy), y + 1];
  return [w, y];
}

const zone = (d, sep) => {
  const z = -d.getTimezoneOffset(),
    a = Math.abs(z);
  return (z < 0 ? '-' : '+') + pad(Math.floor(a / 60)) + sep + pad(a % 60);
};

const TOKENS =
  /\[([^\]]*)\]|YYYY|YY|Y|Qo|Q|MMMM|MMM|MM|Mo|M|DDDD|DDDo|DDD|Do|DD|D|dddd|ddd|dd|do|d|E|e|GGGG|GG|gggg|gg|WW|Wo|W|ww|wo|w|HH|H|hh|h|kk|k|mm|m|ss|s|SSS|SS|S|A|a|X|x|ZZ|Z/g;

/**
 * @param {Date} d
 * @param {string} fmt
 * @returns {string}
 */
export function formatDate(d, fmt) {
  const iso = () => week(d, 1, 4),
    loc = () => week(d, 0, 6),
    h12 = d.getHours() % 12 || 12;
  const f = {
    YYYY: () => pad(d.getFullYear(), 4),
    YY: () => pad(d.getFullYear() % 100),
    Y: () => String(d.getFullYear()),
    Q: () => String(Math.floor(d.getMonth() / 3) + 1),
    Qo: () => ord(Math.floor(d.getMonth() / 3) + 1),
    MMMM: () => MONTHS[d.getMonth()],
    MMM: () => MONTHS[d.getMonth()].slice(0, 3),
    MM: () => pad(d.getMonth() + 1),
    Mo: () => ord(d.getMonth() + 1),
    M: () => String(d.getMonth() + 1),
    DDDD: () => pad(dayOfYear(d), 3),
    DDDo: () => ord(dayOfYear(d)),
    DDD: () => String(dayOfYear(d)),
    Do: () => ord(d.getDate()),
    DD: () => pad(d.getDate()),
    D: () => String(d.getDate()),
    dddd: () => DAYS[d.getDay()],
    ddd: () => DAYS[d.getDay()].slice(0, 3),
    dd: () => DAYS[d.getDay()].slice(0, 2),
    do: () => ord(d.getDay()),
    d: () => String(d.getDay()),
    E: () => String(d.getDay() || 7),
    e: () => String(d.getDay()),
    GGGG: () => pad(iso()[1], 4),
    GG: () => pad(iso()[1] % 100),
    gggg: () => pad(loc()[1], 4),
    gg: () => pad(loc()[1] % 100),
    WW: () => pad(iso()[0]),
    Wo: () => ord(iso()[0]),
    W: () => String(iso()[0]),
    ww: () => pad(loc()[0]),
    wo: () => ord(loc()[0]),
    w: () => String(loc()[0]),
    HH: () => pad(d.getHours()),
    H: () => String(d.getHours()),
    hh: () => pad(h12),
    h: () => String(h12),
    kk: () => pad(d.getHours() || 24),
    k: () => String(d.getHours() || 24),
    mm: () => pad(d.getMinutes()),
    m: () => String(d.getMinutes()),
    ss: () => pad(d.getSeconds()),
    s: () => String(d.getSeconds()),
    SSS: () => pad(d.getMilliseconds(), 3),
    SS: () => pad(Math.floor(d.getMilliseconds() / 10)),
    S: () => String(Math.floor(d.getMilliseconds() / 100)),
    A: () => (d.getHours() < 12 ? 'AM' : 'PM'),
    a: () => (d.getHours() < 12 ? 'am' : 'pm'),
    X: () => String(Math.floor(d.getTime() / 1000)),
    x: () => String(d.getTime()),
    ZZ: () => zone(d, ''),
    Z: () => zone(d, ':'),
  };
  return String(fmt).slice(0, 1000).replace(TOKENS, (t, lit) => (lit !== undefined ? lit : f[t]()));
}

/**
 * The core Templates plugin: `{{title}}` (and any other var), then `{{date}}`, `{{time}}`, `{{date:FORMAT}}`,
 * `{{time:FORMAT}}`.
 * @param {string} text
 * @param {Record<string, string>} [vars]
 * @param {{ dateFormat?: string, timeFormat?: string }} [options]
 * @param {Date} [now]
 * @returns {string}
 */
export function fillTemplate(text, vars = {}, { dateFormat, timeFormat } = {}, now = new Date()) {
  for (const [k, v] of Object.entries(vars)) text = text.replace(new RegExp(`{{${k}}}`, 'gi'), () => v);
  return text.replace(/{{(date|time)(?::((?:(?!{{).)*?))?}}/gi, (_, kind, fmt) =>
    formatDate(now, fmt || (kind.toLowerCase() === 'date' ? dateFormat || 'YYYY-MM-DD' : timeFormat || 'HH:mm')),
  );
}

/**
 * The core Daily notes plugin: the note's title from `format`, the folders to try (a set folder must exist), the
 * template file. Null when the folder, the title or the template would point out of the vault.
 * @param {{ format?: string, folder?: string, template?: string }} [daily] .obsidian/daily-notes.json
 * @param {{ newFileLocation?: string, newFileFolderPath?: string }} [app] .obsidian/app.json
 * @param {Date} [now]
 * @returns {{ folders: string[]; name: string; template: string; } | null}
 */
export function dailyNote(daily = {}, app = {}, now = new Date()) {
  const name = formatDate(now, daily.format || 'YYYY-MM-DD').trim();
  const folder = daily.folder ? inVault(daily.folder) : '';
  let template = daily.template ? inVault(daily.template) : '';
  if (folder == null || template == null || inVault(name) !== name) return null;
  if (template && !/\.[^/.]+$/.test(template)) template += '.md';
  return { folders: folder ? [folder] : newNoteFolders(app, ''), name, template };
}
