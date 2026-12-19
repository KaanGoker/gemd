import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuMs } from './cpu.mjs';
import { diff, kind, revertHunk, carry, changedCards } from '../src/core/changes.mjs';
import { apply, parse } from '../src/core/kanban.mjs';

const revert = (cur, h) => apply(cur, [revertHunk(cur, h)]);
const cost = hs => hs.reduce((n, h) => n + h.oldLines.length + h.newLines.length, 0);

test('no change gives no hunks', () => {
  assert.deepEqual(diff('a\nb\n', 'a\nb\n'), []);
  assert.deepEqual(diff('', ''), []);
});

test('added, changed and deleted lines in the middle', () => {
  assert.deepEqual(diff('a\nb\nc', 'a\nx\nb\nc'), [{ fromLine: 1, toLine: 2, oldFrom: 1, oldLines: [], newLines: ['x'] }]);
  assert.deepEqual(diff('a\nb\nc', 'a\nB\nc'), [{ fromLine: 1, toLine: 2, oldFrom: 1, oldLines: ['b'], newLines: ['B'] }]);
  assert.deepEqual(diff('a\nb\nc', 'a\nc'), [{ fromLine: 1, toLine: 1, oldFrom: 1, oldLines: ['b'], newLines: [] }]);
  assert.equal(kind(diff('a', 'a\nx')[0]), 'add');
  assert.equal(kind(diff('a', 'b')[0]), 'change');
  assert.equal(kind(diff('a\nb', 'a')[0]), 'delete');
});

test('hunks at the start and the end of the file', () => {
  assert.deepEqual(diff('b\nc', 'a\nb\nc'), [{ fromLine: 0, toLine: 1, oldFrom: 0, oldLines: [], newLines: ['a'] }]);
  assert.deepEqual(diff('a\nb', 'a\nb\nc'), [{ fromLine: 2, toLine: 3, oldFrom: 2, oldLines: [], newLines: ['c'] }]);
  assert.deepEqual(diff('a\nb\n', 'a\nb\nc\n'), [{ fromLine: 2, toLine: 3, oldFrom: 2, oldLines: [], newLines: ['c'] }]);
  assert.deepEqual(diff('a\nb\nc', 'b\nc'), [{ fromLine: 0, toLine: 0, oldFrom: 0, oldLines: ['a'], newLines: [] }]);
  assert.deepEqual(diff('a\nb\nc', 'a\nb'), [{ fromLine: 2, toLine: 2, oldFrom: 2, oldLines: ['c'], newLines: [] }]);
});

test('two hunks with one equal line between stay separate; touching edits merge', () => {
  const h = diff('a\nb\nc\nd\ne', 'a\nB\nc\nD\ne');
  assert.equal(h.length, 2);
  assert.deepEqual(h.map(x => [x.fromLine, x.newLines]), [[1, ['B']], [3, ['D']]]);
  const m = diff('a\nb\nc\nd', 'a\nB\nX\nd');
  assert.equal(m.length, 1);
  assert.deepEqual(m[0].oldLines, ['b', 'c']);
  assert.deepEqual(m[0].newLines, ['B', 'X']);
});

test('revert puts each kind of hunk back byte for byte', () => {
  const cases = [
    ['a\nb\nc', 'a\nx\nb\nc'], ['a\nb\nc', 'a\nB\nc'], ['a\nb\nc', 'a\nc'],
    ['b\nc', 'a\nb\nc'], ['a\nb', 'a\nb\nc'], ['a\nb\n', 'a\nb\nc\n'], ['a\nb\nc', 'b\nc'], ['a\nb\nc', 'a\nb'],
    ['a\nb\nc\n', 'a\nb\n'], ['x', ''], ['', 'x'], ['', 'x\ny\n'], ['a\n', 'a'], ['a', 'a\n'], ['\n\n', '\n'],
  ];
  for (const [base, cur] of cases) {
    const h = diff(base, cur);
    assert.equal(h.length, 1, JSON.stringify([base, cur]));
    assert.equal(revert(cur, h[0]), base, JSON.stringify([base, cur]));
  }
});

test('reverting one of two adjacent hunks keeps the other', () => {
  const base = 'a\nb\nc\nd\ne', cur = 'a\nB\nc\nD\ne';
  const [h1, h2] = diff(base, cur);
  assert.equal(revert(cur, h1), 'a\nb\nc\nD\ne');
  assert.equal(revert(cur, h2), 'a\nB\nc\nd\ne');
  const left = diff(base, revert(cur, h2));
  assert.equal(left.length, 1);
  assert.deepEqual(left[0].newLines, ['B']);
});

test('random texts: reverting every hunk in turn gives the baseline', () => {
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const words = ['a', 'b', 'c', '', 'd'];
  const make = () => Array.from({ length: rnd(9) }, () => words[rnd(words.length)]).join('\n') + (rnd(2) ? '\n' : '');
  for (let i = 0; i < 400; i++) {
    const base = make();
    let cur = make();
    for (let guard = 0; guard < 100 && cur !== base; guard++) {
      const h = diff(base, cur);
      assert.ok(h.length > 0);
      const next = revert(cur, h[rnd(h.length)]);
      // Myers is minimal, so one hunk put back always lowers the edit count.
      assert.ok(cost(diff(base, next)) < cost(h), JSON.stringify([base, cur]));
      cur = next;
    }
    assert.equal(cur, base);
  }
});

test('a big file with a few changes diffs quickly and exactly', () => {
  const lines = Array.from({ length: 20000 }, (_, i) => 'line ' + i);
  const base = lines.join('\n');
  const next = [...lines];
  next[10] = 'changed'; next.splice(15000, 0, 'added'); next.splice(19990, 1);
  let h;
  assert.ok(cpuMs(() => { h = diff(base, next.join('\n')); }, 500) < 500);
  assert.deepEqual(h.map(kind), ['change', 'add', 'delete']);
});

test('own edits outside the changed lines move the baseline along', () => {
  const base = 'a\nb\nc\nd', cur = 'a\nb\nX\nc\nd';
  // Typing on line "a" (not changed from outside) goes into the baseline too.
  const b2 = carry(base, cur, [{ from: 1, to: 1, insert: '!' }]);
  assert.equal(b2, 'a!\nb\nc\nd');
  // Editing inside the added line leaves the baseline alone, so the line stays marked.
  assert.equal(carry(base, cur, [{ from: 4, to: 5, insert: 'Y' }]), base);
  // A new line typed right after line "d" is the user's.
  assert.equal(carry(base, cur, [{ from: 9, to: 9, insert: '\ne' }]), 'a\nb\nc\nd\ne');
  // No outside change: the baseline is just the edited text.
  assert.equal(carry('a\nb', 'a\nb', [{ from: 0, to: 1, insert: 'z' }, { from: 3, to: 3, insert: 'q' }]), 'z\nbq');
});

test('own edits next to a deleted spot land on the right side of the deleted lines', () => {
  const base = 'a\nold\nb', cur = 'a\nb';
  assert.equal(carry(base, cur, [{ from: 2, to: 2, insert: '>' }]), 'a\nold\n>b');
  assert.equal(carry(base, cur, [{ from: 1, to: 1, insert: '<' }]), 'a<\nold\nb');
});

test('carry with several changes in one transaction', () => {
  const base = 'a\nb\nc', cur = 'a\nB\nc';
  assert.equal(carry(base, cur, [{ from: 0, to: 1, insert: 'A' }, { from: 4, to: 5, insert: 'C' }]), 'A\nb\nC');
  const after = apply(cur, [{ from: 0, to: 1, insert: 'A' }, { from: 4, to: 5, insert: 'C' }]);
  assert.deepEqual(diff('A\nb\nC', after).map(h => h.newLines), [['B']]);
});

test('one wide own edit (an undo) still moves the baseline on the lines that were not changed from outside', () => {
  const base = 'a\nb\nc', cur = 'a\nb\nC';
  assert.equal(carry(base, cur, [{ from: 2, to: 5, insert: 'B\nC' }]), 'a\nB\nc');
  // Undoing the outside change and an own edit at once: the outside part is just gone, the own part reaches the baseline.
  assert.equal(carry('a\nb\nc\nd', 'a\nX\nb\nc\nd', [{ from: 2, to: 7, insert: 'b\nc!' }]), 'a\nb\nc!\nd');
});

const board = cards => `---\n\nkanban-plugin: board\n\n---\n\n## To Do\n\n${cards[0]}\n\n## Doing\n\n${cards[1]}\n\n## Done\n\n${cards[2]}\n`;

test('board: added, edited and moved cards are changed; untouched and reordered ones are not', () => {
  const base = board(['- [ ] one\n- [ ] two\n- [ ] three', '- [ ] four\n\t- [ ] sub', '- [x] five']);
  const cur = board(['- [ ] three\n- [ ] one\n- [ ] new', '- [ ] four\n\t- [x] sub\n- [ ] two', '- [x] five']);
  const set = changedCards(base, cur), lanes = parse(cur);
  const names = lanes.flatMap(l => l.cards.filter(c => set.has(c.start)).map(c => l.title + ':' + c.text));
  assert.deepEqual(names, ['To Do:new', 'Doing:four', 'Doing:two']);
  assert.equal(changedCards(cur, cur).size, 0);
});

test('board: a duplicated card counts once as new', () => {
  const base = board(['- [ ] one', '', '']);
  const cur = board(['- [ ] one\n- [ ] one', '', '']);
  assert.equal(changedCards(base, cur).size, 1);
});
