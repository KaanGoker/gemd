import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketOf, groupByDate, plusDays, GROUPS } from '../src/core/dategroups.mjs';

test('bucketOf puts a date in today, tomorrow or after; overdue counts as today', () => {
  const now = '2026-12-18';
  assert.equal(bucketOf('', now), '');
  assert.equal(bucketOf('2026-12-18', now), 'today');
  assert.equal(bucketOf('2026-12-13', now), 'today');
  assert.equal(bucketOf('2025-01-01', now), 'today');
  assert.equal(bucketOf('2026-12-19', now), 'tomorrow');
  assert.equal(bucketOf('2026-12-20', now), 'after');
  assert.equal(bucketOf('2027-01-01', now), 'after');
  assert.equal(bucketOf('2026-12-31', '2026-12-30'), 'tomorrow');
  assert.equal(bucketOf('2027-01-01', '2026-12-31'), 'tomorrow');
});

test('plusDays crosses months and years', () => {
  assert.equal(plusDays('2026-12-31', 1), '2027-01-01');
  assert.equal(plusDays('2026-02-28', 1), '2026-03-01');
  assert.equal(plusDays('2026-12-18', 0), '2026-12-18');
});

test('groupByDate keeps undated first, drops empty groups, sorts by date inside a group, stable', () => {
  const items = [
    { id: 'a', due: '2026-12-21' },
    { id: 'b', due: '' },
    { id: 'c', due: '2026-12-18' },
    { id: 'd', due: '2026-12-13' },
    { id: 'e', due: '2026-12-20' },
    { id: 'f', due: '' },
    { id: 'g', due: '2026-12-18' },
  ];
  const g = groupByDate(items, x => x.due, '2026-12-18');
  assert.deepEqual(g.map(x => x.key), ['', 'today', 'after']);
  assert.deepEqual(g.map(x => x.items.map(i => i.id).join('')), ['bf', 'dcg', 'ea']);
  assert.deepEqual(groupByDate([], x => x.due, '2026-12-18'), []);
  assert.deepEqual(GROUPS.map(x => x.name), ['Today', 'Tomorrow', 'After']);
});
