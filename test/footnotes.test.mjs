import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defOf, scanFootnotes } from '../src/core/footnotes.mjs';
import { mayReplace } from '../src/core/hiddenGuard.mjs';

const T = 'A claim[^a] and another[^b], plus inline^[quick note] and again[^a].\n\n[^a]: First note.\n  More of it.\n\n[^b]: Second.\n\n[^c]: Unused.\n';

test('references, inline notes and definitions are found and numbered by first appearance', () => {
  const s = scanFootnotes(T);
  assert.deepEqual(s.refs.map(r => [r.label, r.n]), [['a', 1], ['b', 2], ['a', 1]]);
  assert.deepEqual(s.inlines.map(r => [r.text, r.n]), [['quick note', 3]]);
  assert.deepEqual(s.defs.map(d => [d.label, d.n]), [['a', 1], ['b', 2], ['c', null]]);
  assert.equal(defOf(s.defs, 'a').text, 'First note. More of it.');
  assert.equal(T.slice(s.refs[0].from, s.refs[0].to), '[^a]');
  assert.equal(T.slice(s.inlines[0].from, s.inlines[0].to), '^[quick note]');
  const a = s.defs[0];
  assert.equal(T.slice(a.labelFrom, a.labelTo), '[^a]: ');
  assert.equal(a.firstRef, s.refs[0].from);
  assert.equal(T.slice(a.to - 11, a.to), 'More of it.');
});

test('code, fences, front matter and escapes are skipped', () => {
  const t = '---\nx: "[^no]"\n---\n`[^no]` and \\[^no] and ``^[no]`` ok[^yes]\n```\n[^no]: in code\n[^no]\n```\n[^yes]: real\n';
  const s = scanFootnotes(t);
  assert.deepEqual(s.refs.map(r => r.label), ['yes']);
  assert.equal(s.inlines.length, 0);
  assert.deepEqual(s.defs.map(d => d.label), ['yes']);
});

test('a reference to a missing definition still gets a number', () => {
  const s = scanFootnotes('x[^gone]\n');
  assert.equal(s.refs[0].n, 1);
  assert.equal(defOf(s.defs, 'gone'), undefined);
});

test('bounded on hostile input', () => {
  const many = '[^a]'.repeat(100000) + '\n';
  const s = scanFootnotes(many);
  assert.ok(s.refs.length <= 5000);
  const long = '[^x]: a\n' + '  b\n'.repeat(5000);
  assert.ok(scanFootnotes(long).defs[0].text.length < 2000);
  assert.ok(scanFootnotes('^['.repeat(50000) + '\n').inlines.length === 0);
});

test('footnote text with hidden characters stays source (footnote widget)', () => {
  assert.equal(mayReplace('[^a' + String.fromCharCode(0x200b) + ']', true), false);
  assert.equal(mayReplace('^[quick' + String.fromCodePoint(0xe0041) + ']', true), false);
  assert.equal(mayReplace('[^a]', true), true);
});
