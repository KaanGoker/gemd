import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuMs } from './cpu.mjs';
import { parseBase } from '../src/core/bases/parse.mjs';
import { runBase } from '../src/core/bases/run.mjs';
import { makeNote } from '../src/core/bases/note.mjs';
import { Unsupported } from '../src/core/bases/types.mjs';
import { evaluate } from '../src/core/bases/evaluate.mjs';

// A .base file in a cloned vault is untrusted. Every case here must end fast with an unsupported cell or "too
// complex", never freeze the editor, and the rest of the view must still render.
const NOW = Date.now();
const notes = [
  makeNote({ path: 'A.md', text: '---\nrating: 5\ns: ' + 'x'.repeat(1100) + '\n---\n', mtime: NOW }),
  makeNote({ path: 'B.md', text: '---\nrating: 3\n---\n', mtime: NOW }),
];
const rep = (s, n) => Array(n).fill(s).join(',');
// Shared nesting: each formula holds 100 references to the one below, so the value is 100^4 items deep and tiny to write.
const tower = (p = '') => ({
  [p + 'a']: `[${rep('1', 100)}]`,
  [p + 'b']: `[${rep(`formula.${p}a`, 100)}]`,
  [p + 'c']: `[${rep(`formula.${p}b`, 100)}]`,
  [p + 'd']: `[${rep(`formula.${p}c`, 100)}]`,
});
const yamlOf = formulas => {
  const keys = Object.keys(formulas);
  return `formulas:\n${keys.map(k => `  ${k}: '${formulas[k].replace(/'/g, "''")}'`).join('\n')}\nviews:\n  - type: table\n    order: [file.name, rating, ${keys.map(k => 'formula.' + k).join(', ')}]\n`;
};

// Without the budgets these would run for minutes or fill the memory; the limit leaves room for a slow CI machine.
const FAST = 1000;

function view(extra) {
  const base = parseBase(yamlOf({ ...tower(), ...tower('x'), ...extra })).base;
  let r;
  // No wall clock deadline here: the step budget alone has to end these.
  const ms = cpuMs(() => { r = runBase(base, notes, { now: NOW, deadlineMs: Infinity }); }, FAST);
  return { r, ms, cell: name => r.groups[0].rows[0].cells[r.columns.findIndex(c => c.id === 'formula.' + name)] };
}

const CASES = {
  'flat of a shared tower': 'formula.d.flat()',
  'join of a shared tower': 'formula.d.join("-")',
  'map then flat': 'formula.d.map(value.flat()).flat()',
  'flat of nested maps': 'formula.d.map(value.map(value.map(value.flat())))',
  'unique of a shared tower': 'formula.d.unique()',
  'sort of a shared tower': 'formula.d.sort()',
  'contains a tower': 'formula.d.contains(formula.xc)',
  'equality of two towers': 'formula.d == formula.xd',
  'inequality of two towers': 'formula.d != formula.xd',
  'containsAll of towers': 'formula.d.containsAll(formula.xc, formula.xc, formula.xc)',
  'toString of a tower': 'formula.d.toString()',
  'tower plus text': 'formula.d + "x"',
  'huge join separator': 'formula.b.join("x".repeat(900))',
  'reduce doubling text': `[${rep('1', 60)}].reduce(acc + acc, "ab")`,
  'reduce doubling list': `[${rep('1', 60)}].reduce(acc + acc, [1])`,
  'repeat of repeat': '"abc".repeat(900).repeat(900)',
  'replace that amplifies': '"a".repeat(1000).replace("a", "b".repeat(1000))',
  'regex replace that amplifies': '"aaaa".replace(/a/g, "b".repeat(50000))',
  'split into too many parts': '"a".repeat(50000).split("")',
  'split on a tower join': 'formula.c.join("").split("")',
  'nested loops over a list': `[${rep('1', 100)}].map([${rep('1', 100)}].map([${rep('1', 100)}].map(value)))`,
  'filter inside reduce inside map': `[${rep('1', 100)}].map([${rep('1', 100)}].reduce(acc + [${rep('1', 100)}].filter(value > 0).length, 0))`,
  'catastrophic regex (a+)+': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/(a+)+$/, "")',
  'catastrophic regex (a|aa)+': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/(a|aa)+$/, "")',
  'catastrophic regex (\\d+)*x': '"1111111111111111111111111!".replace(/(\\d+)*x/, "")',
  'catastrophic regex nested lazy': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/(a*?)*b/, "")',
  'regex with lookahead': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/(?=(a+)+b)a/, "")',
  'regex polynomial a*a*a*b': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/a*a*a*b/, "")',
  'regex polynomial dot-star': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/.*.*.*x/, "")',
  'regex digits twice': '"1111111111111111111111111!".replace(/\\d+\\d+x/, "")',
  'regex backreference': '"aaaa".replace(/(a+)\\1/, "")',
  'regex on a long note property': 's.replace(/x/, "")',
  'regex quantified group {2,}': '"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!".replace(/(a{1,5}){2,}$/, "")',
};

for (const [name, expr] of Object.entries(CASES))
  test(`adversarial: ${name} ends fast and the rest of the view renders`, () => {
    const { r, ms, cell } = view({ evil: expr });
    assert.equal(cell('evil').t, 'unsupported', `${name} gave ${JSON.stringify(cell('evil')).slice(0, 120)}`);
    assert.ok(ms < FAST, `${name} took ${ms.toFixed(0)} ms`);
    assert.equal(r.shown, 2);
    assert.deepEqual(r.groups[0].rows[0].cells[1], { t: 'number', v: 5 }, 'plain cells still render');
  });

test('adversarial: the same cases through evaluate alone also end fast with Unsupported', () => {
  const formulas = { ...tower(), ...tower('x') };
  for (const [name, expr] of Object.entries(CASES)) {
    const ms = cpuMs(() => {
      const ctx = { note: notes[0], thisNote: null, now: NOW, formulas, cache: new Map(), find: () => null, deadline: Infinity };
      assert.throws(() => evaluate(expr, ctx), Unsupported, name);
    }, 100);
    assert.ok(ms < FAST, `${name} took ${ms.toFixed(0)} ms`);
  }
});

test('adversarial: the wall clock deadline stops a view that is over time', () => {
  const base = parseBase(yamlOf({ evil: `[${rep('1', 100)}].map([${rep('1', 100)}].map(value))` })).base;
  const r = runBase(base, notes, { now: NOW, deadlineMs: -1 });
  const cell = r.groups[0].rows[0].cells[2];
  assert.equal(cell.t, 'unsupported');
  assert.match(cell.reason, /too complex/);
  assert.equal(r.shown, 2);
});

test('allowed and still fast: simple patterns, one quantifier per atom, alternation, anchors, classes', () => {
  const ev = src => evaluate(src, { note: notes[1], thisNote: null, now: NOW, formulas: {}, cache: new Map(), find: () => null });
  assert.equal(ev('"foo123bar".replace(/\\d+/, "-")'), 'foo-bar');
  assert.equal(ev('"foo123bar".replace(/^foo/, "")'), '123bar');
  assert.equal(ev('"a-b".replace(/(a|b)-(a|b)/, "X")'), 'X');
  assert.equal(ev('"abc".replace(/[a-c]+x?/, "Z")'), 'Z');
  assert.equal(ev('"2026-12-18".replace(/\\d+-\\d+-\\d+/, "D")'), 'D');
  assert.equal(ev('"x1y22".replace(/\\d+/g, "#")'), 'x#y#');
  assert.equal(ev('/^c.t$/.matches("cat")'), true);
  assert.equal(ev('"a  b".split(/\\s+/).length'), 2);
});

import { okKey as okKeyGuard } from '../src/core/frontmatter.mjs';
import { imageOf as imageOfGuard } from '../src/core/bases/cells.mjs';
import { editableKey as editableKeyGuard } from '../src/core/bases/props.mjs';

test('property keys with any line break or control char are refused, and such columns are not editable', () => {
  for (const k of ['a\rb', 'a\nb', 'a\u2028b', 'a\u2029b', 'a\u0000b', 'a\u001bb']) {
    assert.equal(okKeyGuard(k), false, JSON.stringify(k));
    assert.equal(editableKeyGuard('note.' + k), null);
  }
  assert.equal(okKeyGuard('rating'), true);
});

test('remote cover URLs are never loaded', () => {
  assert.equal(imageOfGuard('https://evil.example/p.png?u=1'), null);
  assert.equal(imageOfGuard('http://x/y.png'), null);
  assert.equal(imageOfGuard('#ff0000').kind, 'color');
  assert.equal(imageOfGuard('[[Covers/a.png]]').kind, 'link');
});
