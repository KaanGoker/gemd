import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInput, propertyEdit } from '../src/core/bases/edit.mjs';
import { readProperties, propertyChange } from '../src/core/frontmatter.mjs';
import { Doc } from '../src/core/doc.mjs';

const apply = (t, e) => (e ? t.slice(0, e.from) + e.insert + t.slice(e.to) : t);
const set = (t, k, v) => apply(t, propertyEdit(t, k, v));
const diff = (a, b) => {
  const x = a.split('\n'),
    y = b.split('\n');
  return y.map((l, i) => [x[i], l]).filter(([p, q]) => p !== q);
};

test('readProperties: scalars, lists, none', () => {
  const p = readProperties('---\na: 1\nb: "two"\nc: [x, y]\nd:\n  - 1\n  - z\ne: true\nf:\n---\nbody');
  assert.deepEqual(p, { a: 1, b: 'two', c: ['x', 'y'], d: [1, 'z'], e: true, f: null });
  assert.deepEqual(readProperties('no front matter'), {});
  assert.deepEqual(readProperties('---\na: 1\nnever closed'), {});
});

test('propertyEdit: one line changes, the rest is byte for byte the same', () => {
  const t = '---\ntitle: Dune # keep me\nrating: 5\ntags: [a]\n---\nBody\n\nrating: 5 stays\n';
  const out = set(t, 'rating', 4);
  assert.deepEqual(diff(t, out), [['rating: 5', 'rating: 4']]);
  assert.equal(set(t, 'title', 'Emma'), t.replace('Dune', 'Emma'), 'a trailing comment survives');
  assert.equal(propertyEdit(t, 'rating', 5), null, 'same value, no edit');
  assert.equal(set(t, 'status', 'read'), t.replace('tags: [a]\n', 'tags: [a]\nstatus: read\n'));
  assert.equal(set(t, 'tags', ['a', 'b']), t.replace('tags: [a]', 'tags:\n  - a\n  - b'));
  assert.equal(set(t, 'rating', null), t.replace('rating: 5', 'rating:'));
});

test('propertyEdit: quotes values that need them, creates front matter', () => {
  assert.equal(set('Body\n', 'status', 'to: do'), '---\nstatus: "to: do"\n---\nBody\n');
  assert.equal(set('---\na: 1\n---\n', 'a', '7'), '---\na: "7"\n---\n');
  assert.equal(set('---\na: 1\n---\n', 'a', 'yes'), '---\na: "yes"\n---\n');
});

test('propertyEdit: CRLF files and a BOM keep their line ends, offsets match the text VS Code holds', () => {
  const t = '---\r\ntitle: Dune\r\nrating: 5\r\n---\r\nBody\r\n';
  assert.equal(set(t, 'rating', 3), t.replace('rating: 5', 'rating: 3'));
  assert.equal(set(t, 'new', 'x'), t.replace('rating: 5\r\n', 'rating: 5\r\nnew: x\r\n'));
  const bom = '\uFEFF---\nrating: 5\n---\n';
  const held = bom.slice(1), // VS Code holds the text without the BOM
    e = propertyEdit(bom, 'rating', 2);
  assert.equal(held.slice(0, e.from) + e.insert + held.slice(e.to), '---\nrating: 2\n---\n');
});

test('propertyEdit refuses what it cannot write as a line', () => {
  assert.throws(() => propertyEdit('---\na: 1\n---\n', 'bad: key', 1), /property name/);
  assert.throws(() => propertyEdit('---\na: 1\n---\n', 'a', 'x\ny'), /one front matter line/);
  assert.throws(() => propertyEdit('---\na: 1\nno close', 'a', 2), /closing/);
  assert.throws(() => propertyChange(new Doc('---\na: 1\n'), 'a', 2));
});

test('parseInput: typed text takes the shape of the old value', () => {
  assert.equal(parseInput('4', 5), 4);
  assert.equal(parseInput('4', 'text'), '4');
  assert.equal(parseInput('4', null), 4);
  assert.equal(parseInput(' hello ', 'x'), 'hello');
  assert.equal(parseInput('', 'x'), null);
  assert.equal(parseInput('TRUE', false), true);
  assert.equal(parseInput('maybe', false), 'maybe');
  assert.deepEqual(parseInput('a, b ,3', ['x']), ['a', 'b', 3]);
  assert.deepEqual(parseInput('', ['x']), []);
});
