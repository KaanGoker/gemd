import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SORTS, sortTasks } from '../src/core/tasksort.mjs';

const items = [
  { id: 'a', due: '2026-12-21', title: 'Desk lamp' },
  { id: 'b', due: '2026-12-18', title: 'morning: emails' },
  { id: 'c', due: '', title: 'apply paint' },
  { id: 'd', due: '2026-12-19', title: 'Zeta' },
  { id: 'e', due: '2026-12-18', title: 'call' },
  { id: 'f', due: '', title: 'Book' },
];
const ids = (mode) => sortTasks(items, mode, x => x.due, x => x.title).map(x => x.id).join('');

test('my order keeps the file order and returns a copy', () => {
  assert.equal(ids(''), 'abcdef');
  assert.equal(ids('nonsense'), 'abcdef');
  assert.notEqual(sortTasks(items, '', x => x.due, x => x.title), items);
});

test('date orders: soonest and latest first, undated last in both, ties keep file order', () => {
  assert.equal(ids('soon'), 'bedacf');
  assert.equal(ids('late'), 'adbecf');
});

test('title A to Z ignores case', () => {
  assert.equal(ids('title'), 'cfeabd');
});

test('time of day breaks a tie on the same day when given', () => {
  const t = [{ id: 'x', due: '2026-12-18 14:00' }, { id: 'y', due: '2026-12-18 09:00' }, { id: 'z', due: '2026-12-18' }];
  assert.equal(sortTasks(t, 'soon', x => x.due, x => '').map(x => x.id).join(''), 'zyx');
  assert.equal(sortTasks(t, 'late', x => x.due, x => '').map(x => x.id).join(''), 'xyz');
});

test('every mode has a menu name; my order first', () => {
  assert.deepEqual(SORTS.map(s => s.key), ['', 'soon', 'late', 'title']);
  assert.deepEqual(SORTS.map(s => s.name), ['My order', 'Date: soonest first', 'Date: latest first', 'Title A to Z']);
});
