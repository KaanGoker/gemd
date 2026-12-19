// @ts-check
// Bases expressions as a syntax tree: `file.hasTag("a") && price > 10`, `(now() - file.ctime).days`.
import { Unsupported } from './types.mjs';
import { safeRegex } from './safeRegex.mjs';

const OPS = ['&&', '||', '==', '!=', '>=', '<=', '+', '-', '*', '/', '%', '>', '<', '!', '(', ')', '[', ']', ',', '.'];

/**
 * Tokens: { t: 'num'|'str'|'id'|'re'|'op', v }. A `/` where an operand is expected starts a regular expression.
 * @param {string} src
 * @returns {{ t: string, v: string | number | RegExp }[]}
 */
export function tokenize(src) {
  const out = [];
  let i = 0;
  const operandNext = () => !out.length || (out.at(-1).t === 'op' && ![')', ']'].includes(out.at(-1).v));
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) i++;
    else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || '') && operandNext())) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
      out.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
    } else if (c === '"' || c === "'") {
      let s = '',
        j = i + 1;
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\' && j + 1 < src.length) {
          const n = src[++j];
          s += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        } else s += src[j];
        j++;
      }
      if (j >= src.length) throw new Unsupported('unterminated string');
      out.push({ t: 'str', v: s });
      i = j + 1;
    } else if (/[A-Za-z_$]/.test(c)) {
      const m = /^[\w$]+/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
    } else if (c === '/' && operandNext()) {
      let j = i + 1;
      while (j < src.length && src[j] !== '/') j += src[j] === '\\' ? 2 : 1;
      if (j >= src.length) throw new Unsupported('unterminated regular expression');
      const flags = /^[a-z]*/.exec(src.slice(j + 1))[0];
      out.push({ t: 're', v: safeRegex(src.slice(i + 1, j), flags) });
      i = j + 1 + flags.length;
    } else {
      const op = OPS.find(o => src.startsWith(o, i));
      if (!op) throw new Unsupported(`unexpected "${c}"`);
      out.push({ t: 'op', v: op });
      i += op.length;
    }
  }
  return out;
}

const BIN = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];

/**
 * @typedef {{ k: string, [key: string]: unknown }} Node
 */

/**
 * Parse an expression into a tree; throws Unsupported on anything this reader does not understand.
 * @param {string} src
 * @returns {Node}
 */
export function parseExpr(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p],
    isOp = v => toks[p]?.t === 'op' && toks[p].v === v,
    eat = v => {
      if (!isOp(v)) throw new Unsupported(`expected "${v}"`);
      p++;
    };
  const level = n => {
    if (n === BIN.length) return unary();
    let l = level(n + 1);
    while (peek()?.t === 'op' && BIN[n].includes(/** @type {string} */ (peek().v))) {
      const op = toks[p++].v;
      l = { k: 'bin', op, l, r: level(n + 1) };
    }
    return l;
  };
  const unary = () => {
    if (isOp('!') || isOp('-')) {
      const op = toks[p++].v;
      return { k: 'un', op, arg: unary() };
    }
    return postfix(primary());
  };
  const args = () => {
    const a = [];
    while (!isOp(')')) {
      a.push(level(0));
      if (!isOp(')')) eat(',');
    }
    eat(')');
    return a;
  };
  const postfix = n => {
    for (;;) {
      if (isOp('.')) {
        p++;
        const t = toks[p++];
        if (t?.t !== 'id') throw new Unsupported('expected a name after "."');
        n = { k: 'mem', obj: n, name: t.v };
      } else if (isOp('[')) {
        p++;
        const index = level(0);
        eat(']');
        n = { k: 'idx', obj: n, index };
      } else if (isOp('(')) {
        p++;
        n = { k: 'call', callee: n, args: args() };
      } else return n;
    }
  };
  const primary = () => {
    const t = toks[p++];
    if (!t) throw new Unsupported('the expression ends too early');
    if (t.t === 'num') return { k: 'lit', v: t.v };
    if (t.t === 'str') return { k: 'lit', v: t.v };
    if (t.t === 're') return { k: 'lit', v: t.v };
    if (t.t === 'id') {
      if (t.v === 'true' || t.v === 'false') return { k: 'lit', v: t.v === 'true' };
      return t.v === 'null' ? { k: 'lit', v: null } : { k: 'id', name: t.v };
    }
    if (t.v === '(') {
      const e = level(0);
      eat(')');
      return e;
    }
    if (t.v === '[') {
      const items = [];
      while (!isOp(']')) {
        items.push(level(0));
        if (!isOp(']')) eat(',');
      }
      eat(']');
      return { k: 'list', items };
    }
    throw new Unsupported(`unexpected "${t.v}"`);
  };
  const tree = level(0);
  if (p < toks.length) throw new Unsupported(`unexpected "${toks[p].v}"`);
  return tree;
}
