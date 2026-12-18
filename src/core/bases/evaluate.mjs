// @ts-check
// Evaluate a Bases expression for one note. Anything unknown throws Unsupported; nothing else escapes.
import { parseExpr } from './expr.mjs';
import { BDate, Duration, FileObj, Link, MAX_LIST, MAX_TEXT, Unsupported, capped, compare, equals, parseDate, toStr, truthy, typeOf } from './types.mjs';
import { dateField, dateMethods, durationField, shift, parseDuration } from './fnDate.mjs';
import { anyMethods, numberMethods, objectMethods, regexpMethods, stringMethods } from './fnText.mjs';
import { lazyListMethods, listMethods } from './fnList.mjs';
import { fileMethods, globals, linkMethods } from './fnFile.mjs';
import { arm, charge, sizeOf } from './budget.mjs';

const METHODS = {
  string: stringMethods,
  number: numberMethods,
  object: objectMethods,
  regexp: regexpMethods,
  list: listMethods,
  date: dateMethods,
  file: fileMethods,
  link: linkMethods,
};

const trees = new Map();

/**
 * @param {string} src
 * @returns {import('./expr.mjs').Node}
 */
export function treeOf(src) {
  let t = trees.get(src);
  if (!t) {
    try {
      t = parseExpr(src);
    } catch (e) {
      t = e instanceof Unsupported ? e : new Unsupported(String(e?.message || e));
    }
    if (trees.size > 500) trees.clear();
    trees.set(src, t);
  }
  if (t instanceof Unsupported) throw t;
  return t;
}

// A stored property value as an expression sees it: ISO dates become dates, "[[Note]]" becomes a link.
/**
 * @param {any} v
 * @returns {any}
 */
export function fromProp(v) {
  if (Array.isArray(v)) return v.map(fromProp);
  if (typeof v !== 'string') return v ?? null;
  const l = /^\[\[([^\]|]+)(?:\|([^\]]*))?\]\]$/.exec(v.trim());
  if (l) return new Link(l[1].split('#')[0].trim(), l[2]);
  return parseDate(v) || v;
}

const fileField = (n, name) => {
  const f = {
    name: n.name,
    basename: n.basename,
    path: n.path,
    folder: n.folder,
    ext: n.ext,
    size: n.size,
    properties: Object.fromEntries(Object.entries(n.props).map(([k, v]) => [k, fromProp(v)])),
    tags: n.tags.map(t => '#' + t),
    links: n.links.map(l => new Link(l.target, l.display)),
    ctime: new BDate(n.ctime),
    mtime: new BDate(n.mtime),
  };
  return Object.hasOwn(f, name) ? f[name] : undefined;
};

// The value of property `name` of the note (a front matter key), as an expression sees it.
const noteProp = (n, name) => (n && Object.hasOwn(n.props, name) ? fromProp(n.props[name]) : null);

function member(v, name, env) {
  switch (typeOf(v)) {
    case 'file': {
      const n = v.note;
      charge(env.ctx, name === 'properties' ? Object.keys(n.props).length : name === 'tags' ? n.tags.length : name === 'links' ? n.links.length : 1);
      return fileField(n, name) ?? null;
    }
    case 'object':
      return Object.hasOwn(v, name) ? v[name] : null;
    case 'date':
      return dateField(v, name) ?? null;
    case 'duration':
      return durationField(v, name) ?? null;
    case 'string':
    case 'list':
      return name === 'length' ? v.length : null;
    case 'link': {
      if (name === 'path' || name === 'display') return v[name] ?? null;
      return null;
    }
    default:
      return null;
  }
}

function arith(op, a, b, ctx) {
  const ta = typeOf(a),
    tb = typeOf(b);
  if (ta === 'date' || (ta === 'string' && tb === 'date' && op === '-')) {
    if (op === '-' && tb === 'date') return new Duration(a.t - b.t);
    if (tb === 'duration' || tb === 'string') {
      const dur = tb === 'string' ? parseDuration(b) : b;
      if (op === '+' || op === '-') return shift(a, dur, op === '+' ? 1 : -1);
    }
  }
  if (ta === 'duration' && tb === 'duration' && (op === '+' || op === '-'))
    return new Duration(a.ms + (op === '+' ? b.ms : -b.ms), a.months + (op === '+' ? b.months : -b.months));
  if (op === '+' && (ta === 'string' || tb === 'string')) {
    const x = toStr(a),
      y = toStr(b);
    if (x.length + y.length > MAX_TEXT) throw new Unsupported('result too large');
    charge(ctx, x.length + y.length);
    return x + y;
  }
  if (op === '+' && ta === 'list') {
    const extra = tb === 'list' ? b : [b];
    if (a.length + extra.length > MAX_LIST) throw new Unsupported('result too large');
    charge(ctx, a.length + extra.length);
    return [...a, ...extra];
  }
  const x = Number(a),
    y = Number(b);
  if (ta === 'null' || tb === 'null' || Number.isNaN(x) || Number.isNaN(y)) return null;
  return op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : op === '/' ? x / y : x % y;
}

function relate(op, a, b, ctx) {
  if (typeOf(a) === 'date' && typeOf(b) === 'string') b = parseDate(b) || b;
  if (typeOf(b) === 'date' && typeOf(a) === 'string') a = parseDate(a) || a;
  if (op === '==') return equals(a, b, ctx.tick);
  if (op === '!=') return !equals(a, b, ctx.tick);
  if (typeOf(a) === 'null' || typeOf(b) === 'null') return false;
  const c = compare(a, b);
  return op === '<' ? c < 0 : op === '>' ? c > 0 : op === '<=' ? c <= 0 : c >= 0;
}

function call(node, env) {
  const { callee } = node;
  if (callee.k === 'id') {
    if (callee.name === 'if') {
      const [c, t, f] = node.args;
      if (!c || !t) throw new Unsupported('if() needs a condition and a result');
      return truthy(run(c, env)) ? run(t, env) : f ? run(f, env) : null;
    }
    const fn = globals[callee.name];
    if (!fn) throw new Unsupported(`${callee.name}()`);
    return fn(
      node.args.map(a => run(a, env)),
      env.ctx,
    );
  }
  if (callee.k !== 'mem') throw new Unsupported('call');
  const self = run(callee.obj, env),
    name = callee.name,
    type = typeOf(self);
  if (type === 'list' && Object.hasOwn(lazyListMethods, name))
    return lazyListMethods[name](
      self,
      node.args,
      (n, locals) => run(n, { ctx: env.ctx, locals: { ...env.locals, ...locals } }),
      env.ctx,
    );
  const args = node.args.map(a => run(a, env));
  // A builtin pays for the text or items it is handed before it runs.
  charge(env.ctx, sizeOf(self) + args.reduce((n, a) => n + sizeOf(a), 0));
  if (type === 'null') {
    if (name === 'isEmpty') return true;
    if (name === 'isTruthy') return false;
    if (name === 'toString') return '';
    return null;
  }
  if (type === 'duration' || type === 'boolean') {
    if (Object.hasOwn(anyMethods, name)) return anyMethods[name](self, args, env.ctx);
    throw new Unsupported(`${type}.${name}()`);
  }
  const table = METHODS[type];
  if (table && Object.hasOwn(table, name)) return table[name](self, args, env.ctx);
  if (Object.hasOwn(anyMethods, name)) return anyMethods[name](self, args, env.ctx);
  throw new Unsupported(`${type}.${name}()`);
}

function identifier(name, env) {
  const { ctx, locals } = env;
  if (Object.hasOwn(locals, name)) return locals[name];
  if (name === 'file') return new FileObj(ctx.note);
  if (name === 'note' || name === 'this') charge(ctx, Object.keys((name === 'this' ? ctx.thisNote : ctx.note)?.props || {}).length);
  if (name === 'note') return Object.fromEntries(Object.entries(ctx.note.props).map(([k, v]) => [k, fromProp(v)]));
  if (name === 'this')
    return {
      ...(ctx.thisNote ? Object.fromEntries(Object.entries(ctx.thisNote.props).map(([k, v]) => [k, fromProp(v)])) : {}),
      file: ctx.thisNote ? new FileObj(ctx.thisNote) : null,
    };
  if (name === 'formula') return { __formulas: true };
  return noteProp(ctx.note, name);
}

function formula(name, env) {
  const { ctx } = env;
  const src = ctx.formulas?.[name];
  if (src === undefined) throw new Unsupported(`formula.${name} is not defined`);
  const key = ctx.note.path + '\0' + name;
  if (ctx.cache.has(key)) {
    const v = ctx.cache.get(key);
    if (v === ctx.cache) throw new Unsupported(`formula.${name} refers to itself`);
    if (v instanceof Unsupported) throw v;
    return v;
  }
  ctx.cache.set(key, ctx.cache);
  try {
    const v = run(treeOf(String(src)), { ctx, locals: {} });
    ctx.cache.set(key, v);
    return v;
  } catch (e) {
    ctx.cache.set(key, e instanceof Unsupported ? e : new Unsupported(String(e?.message || e)));
    throw e;
  }
}

function run(node, env) {
  charge(env.ctx, 1);
  return capped(step(node, env));
}

function step(node, env) {
  switch (node.k) {
    case 'lit':
      return node.v;
    case 'list':
      return node.items.map(i => run(i, env));
    case 'id':
      return identifier(node.name, env);
    case 'mem': {
      if (node.obj.k === 'id' && node.obj.name === 'formula' && !Object.hasOwn(env.locals, 'formula'))
        return formula(node.name, env);
      if (node.obj.k === 'id' && node.obj.name === 'note' && !Object.hasOwn(env.locals, 'note'))
        return noteProp(env.ctx.note, node.name);
      return member(run(node.obj, env), node.name, env);
    }
    case 'idx': {
      const o = run(node.obj, env),
        i = run(node.index, env);
      if (Array.isArray(o)) return o[Number(i)] ?? null;
      return typeOf(o) === 'object' ? member(o, String(i), env) : null;
    }
    case 'call':
      return call(node, env);
    case 'un':
      return node.op === '!' ? !truthy(run(node.arg, env)) : -Number(run(node.arg, env));
    case 'bin': {
      if (node.op === '&&') return truthy(run(node.l, env)) && truthy(run(node.r, env));
      if (node.op === '||') return truthy(run(node.l, env)) || truthy(run(node.r, env));
      const a = run(node.l, env),
        b = run(node.r, env);
      return '+-*/%'.includes(node.op) ? arith(node.op, a, b, env.ctx) : relate(node.op, a, b, env.ctx);
    }
    default:
      throw new Unsupported(node.k);
  }
}

// Evaluate `src` for `ctx.note`. ctx: { note, thisNote, now, formulas, cache: Map, find(name, from), total? }.
// Throws Unsupported, nothing else.
/**
 * @param {string | import('./expr.mjs').Node} src
 * @param {any} ctx
 * @returns {any}
 */
export function evaluate(src, ctx) {
  try {
    const node = typeof src === 'string' ? treeOf(src) : src;
    arm(ctx);
    return run(node, { ctx, locals: {} });
  } catch (e) {
    if (e instanceof Unsupported) throw e;
    throw new Unsupported(String(e?.message || e));
  }
}
