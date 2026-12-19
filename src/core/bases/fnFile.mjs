// @ts-check
// Functions of files and links, and the global functions (`if`, `date`, `now`, `link`, ...).
import { BDate, Duration, FileObj, Link, Unsupported, parseDate, toStr } from './types.mjs';
import { parseDuration, startOfDay } from './fnDate.mjs';

const clean = t => String(t).replace(/^#/, '').toLowerCase();

/**
 * @param {FileObj | string | Link} x
 * @param {EvalContext} ctx
 * @param {string} from
 * @returns {import('./note.mjs').BaseNote | null}
 */
function noteOf(x, ctx, from = '') {
  if (x instanceof FileObj) return x.note;
  const name = x instanceof Link ? x.path : String(x);
  return ctx.find(name, from);
}

export const fileMethods = {
  asLink: (f, [d]) => new Link(f.note.path, d === undefined ? undefined : toStr(d)),
  hasLink: (f, [other], ctx) => {
    const target = noteOf(other, ctx, f.note.path);
    return !!target && f.note.links.some(l => ctx.find(l.target, f.note.path) === target);
  },
  hasProperty: (f, [name]) => Object.hasOwn(f.note.props, String(name)),
  hasTag: (f, tags) =>
    tags.some(t => f.note.tags.some(x => clean(x) === clean(t) || clean(x).startsWith(clean(t) + '/'))),
  inFolder: (f, [folder]) => {
    const want = String(folder).replace(/^\/+|\/+$/g, '');
    return want === '' || f.note.folder === want || f.note.folder.startsWith(want + '/');
  },
};

export const linkMethods = {
  asFile: (l, _a, ctx) => {
    const n = ctx.find(l.path, '');
    return n ? new FileObj(n) : null;
  },
  linksTo: (l, [other], ctx) => {
    const from = ctx.find(l.path, ''),
      to = noteOf(other, ctx);
    return !!from && !!to && from.links.some(x => ctx.find(x.target, from.path) === to);
  },
};

const ENT = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => s.replace(/[&<>"']/g, c => ENT[c]);

// Global functions: (args, ctx) => value. `if` is lazy (see evaluate.mjs).
export const globals = {
  escapeHTML: ([s]) => esc(toStr(s)),
  date: ([s]) => {
    if (s instanceof BDate) return s;
    const d = parseDate(toStr(s));
    if (!d) throw new Unsupported(`date("${toStr(s)}")`);
    return d;
  },
  duration: ([s]) => (s instanceof Duration ? s : parseDuration(toStr(s))),
  file: ([x], ctx) => {
    const n = noteOf(x, ctx);
    return n ? new FileObj(n) : null;
  },
  html: ([s]) => toStr(s),
  image: ([x]) => x,
  icon: ([n]) => toStr(n),
  link: ([p, d]) => {
    if (p instanceof FileObj) return new Link(p.note.path, d === undefined ? undefined : toStr(d));
    return new Link(toStr(p), d === undefined ? undefined : toStr(d));
  },
  list: ([x]) => (Array.isArray(x) ? x : x === null || x === undefined ? [] : [x]),
  max: a => Math.max(...a.map(Number)),
  min: a => Math.min(...a.map(Number)),
  now: (_a, ctx) => new BDate(ctx.now),
  number: ([x]) => (x instanceof BDate ? x.t : Number(x instanceof Link ? x.path : x)),
  today: (_a, ctx) => startOfDay(new BDate(ctx.now)),
  random: () => Math.random(),
};
