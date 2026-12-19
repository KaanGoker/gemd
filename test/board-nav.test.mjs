import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveTo, step } from '../src/core/boardNav.mjs';

const G = [[2, 0, 3]];

test('arrows move between cards, skipping empty lists', () => {
  assert.deepEqual(step(G, { r: 0, c: 0, i: 0 }, 'down'), { r: 0, c: 0, i: 1 });
  assert.deepEqual(step(G, { r: 0, c: 0, i: 1 }, 'down'), { r: 0, c: 0, i: 1 });
  assert.deepEqual(step(G, { r: 0, c: 0, i: 1 }, 'right'), { r: 0, c: 2, i: 1 });
  assert.deepEqual(step(G, { r: 0, c: 2, i: 2 }, 'left'), { r: 0, c: 0, i: 1 });
  assert.deepEqual(step(G, { r: 0, c: 2, i: 0 }, 'right'), { r: 0, c: 2, i: 0 });
  assert.deepEqual(step(G, { r: 0, c: 0, i: 0 }, 'up'), { r: 0, c: 0, i: 0 });
});

test('swim rows: up and down continue into the cell above or below', () => {
  const g = [[1, 2], [0, 1], [2, 2]];
  assert.deepEqual(step(g, { r: 0, c: 1, i: 1 }, 'down'), { r: 1, c: 1, i: 0 });
  assert.deepEqual(step(g, { r: 1, c: 1, i: 0 }, 'down'), { r: 2, c: 1, i: 0 });
  assert.deepEqual(step(g, { r: 2, c: 1, i: 0 }, 'up'), { r: 1, c: 1, i: 0 });
  assert.deepEqual(step(g, { r: 0, c: 0, i: 0 }, 'down'), { r: 2, c: 0, i: 0 });
  assert.deepEqual(step(g, { r: 2, c: 0, i: 0 }, 'up'), { r: 0, c: 0, i: 0 });
});

test('empty or odd grids never throw', () => {
  assert.deepEqual(step([], { r: 0, c: 0, i: 0 }, 'down'), { r: 0, c: 0, i: 0 });
  assert.deepEqual(step([[]], { r: 0, c: 0, i: 0 }, 'left'), { r: 0, c: 0, i: 0 });
  assert.equal(moveTo([], { c: 0, i: 0 }, 'left'), null);
});

test('Ctrl+arrows: reorder in a list and move to the next list', () => {
  const n = [3, 0, 2];
  assert.equal(moveTo(n, { c: 0, i: 0 }, 'up'), null);
  assert.deepEqual(moveTo(n, { c: 0, i: 2 }, 'up'), { c: 0, before: 1, focus: { c: 0, i: 1 } });
  assert.deepEqual(moveTo(n, { c: 0, i: 0 }, 'down'), { c: 0, before: 2, focus: { c: 0, i: 1 } });
  assert.deepEqual(moveTo(n, { c: 0, i: 1 }, 'down'), { c: 0, before: null, focus: { c: 0, i: 2 } });
  assert.equal(moveTo(n, { c: 0, i: 2 }, 'down'), null);
  assert.deepEqual(moveTo(n, { c: 0, i: 1 }, 'right'), { c: 1, before: null, focus: { c: 1, i: 0 } });
  assert.deepEqual(moveTo(n, { c: 2, i: 1 }, 'left'), { c: 1, before: null, focus: { c: 1, i: 0 } });
  assert.deepEqual(moveTo([2, 3], { c: 0, i: 1 }, 'right'), { c: 1, before: 1, focus: { c: 1, i: 1 } });
  assert.equal(moveTo(n, { c: 2, i: 0 }, 'right'), null);
});
