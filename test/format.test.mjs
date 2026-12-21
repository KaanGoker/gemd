import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrap, link, commentCallout as comment } from '../src/core/format.mjs';

const run = (t, r) => { let s = t; for (const c of [...r.changes].sort((a, b) => b.from - a.from)) s = s.slice(0, c.from) + c.insert + s.slice(c.to ?? c.from); return [s, s.slice(r.from, r.to)]; };

test('wrap adds and removes marks around the selection', () => {
  assert.deepEqual(run('a word b', wrap('a word b', 2, 6, '**')), ['a **word** b', 'word']);
  assert.deepEqual(run('a **word** b', wrap('a **word** b', 4, 8, '**')), ['a word b', 'word']);
  assert.deepEqual(run('a **word** b', wrap('a **word** b', 2, 10, '**')), ['a word b', 'word']);
  assert.deepEqual(run('ab', wrap('ab', 1, 1, '*')), ['a**b', '']);
  assert.deepEqual(run('x', wrap('x', 0, 1, '%%')), ['%%x%%', 'x']);
});

test('link puts the selection in the text or the address', () => {
  assert.deepEqual(run('see docs', link('see docs', 4, 8)), ['see [docs]()', '']);
  assert.equal(link('see docs', 4, 8).from, 11);
  assert.deepEqual(run('go https://a.b', link('go https://a.b', 3, 14)), ['go [](https://a.b)', '']);
  assert.equal(link('', 0, 0).from, 1);
});

test('comment opens an empty comment callout on an empty line or under the selection, with blank lines around', () => {
  assert.deepEqual(run('', comment('', 0, 0)), ['> [!comment]\n> ', '']);
  assert.equal(comment('', 0, 0).from, 15);
  assert.deepEqual(run('a\n\nb', comment('a\n\nb', 2, 2)), ['a\n\n> [!comment]\n> \n\nb', '']);
  assert.deepEqual(run('one line\nnext', comment('one line\nnext', 2, 5)), ['one line\n\n> [!comment]\n> \n\nnext', '']);
  assert.deepEqual(run('x\n\ny', comment('x\n\ny', 0, 0)), ['x\n\n> [!comment]\n> \n\ny', '']);
  assert.deepEqual(run('a\nb', comment('a\nb', 0, 3)), ['a\nb\n\n> [!comment]\n> ', '']);
  assert.deepEqual(run('end', comment('end', 3, 3)), ['end\n\n> [!comment]\n> ', '']);
  assert.deepEqual(run('a\nb\nc', comment('a\nb\nc', 0, 2)), ['a\n\n> [!comment]\n> \n\nb\nc', '']);
  const r = comment('one line\nnext', 2, 5), out = run('one line\nnext', r)[0];
  assert.equal(out.slice(r.from - 15, r.from), '> [!comment]\n> ');
});

test('comment never lands inside front matter or a code fence', () => {
  const fm = '---\ntitle: x\n---\nbody';
  assert.deepEqual(run(fm, comment(fm, 6, 6)), ['---\ntitle: x\n---\n\n> [!comment]\n> \n\nbody', '']);
  const code = 'a\n```js\nx\n\n```\nb';
  assert.deepEqual(run(code, comment(code, 9, 9)), ['a\n```js\nx\n\n```\n\n> [!comment]\n> \n\nb', '']);
  const open = '```\ncode';
  assert.deepEqual(run(open, comment(open, 5, 5)), ['```\ncode\n\n> [!comment]\n> ', '']);
  const after = '```\nx\n```\ntext';
  assert.deepEqual(run(after, comment(after, 12, 12)), ['```\nx\n```\ntext\n\n> [!comment]\n> ', '']);
});

test('italic inside bold and bold inside italic nest like Obsidian', () => {
  assert.deepEqual(run('a **word** b', wrap('a **word** b', 4, 8, '*')), ['a ***word*** b', 'word']);
  assert.deepEqual(run('a ***word*** b', wrap('a ***word*** b', 5, 9, '*')), ['a **word** b', 'word']);
  assert.deepEqual(run('a *word* b', wrap('a *word* b', 3, 7, '**')), ['a ***word*** b', 'word']);
  assert.deepEqual(run('a ***word*** b', wrap('a ***word*** b', 5, 9, '**')), ['a *word* b', 'word']);
  assert.deepEqual(run('**word**', wrap('**word**', 2, 6, '*')), ['***word***', 'word']);
  assert.deepEqual(run('*word*', wrap('*word*', 1, 5, '**')), ['***word***', 'word']);
  // The marks selected along with the word.
  assert.deepEqual(run('a **word** b', wrap('a **word** b', 2, 10, '*')), ['a ***word*** b', '**word**']);
  assert.deepEqual(run('a *word* b', wrap('a *word* b', 2, 8, '*')), ['a word b', 'word']);
});
