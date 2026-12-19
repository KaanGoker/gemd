import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuMs } from './cpu.mjs';
import { Sim } from '../src/core/graphsim.mjs';

const ring = n => ({ nodes: Array.from({ length: n }, (_, i) => ({ id: i })), edges: Array.from({ length: n }, (_, i) => [i, (i + 1) % n]) });

test('Sim: positions are finite, deterministic and settle', () => {
  const run = () => { const s = new Sim(ring(30)); let k = 0; while (s.alpha > 0.02 && k++ < 2000) s.tick(); return s; };
  const a = run(), b = run();
  assert.ok(a.x.every(Number.isFinite) && a.y.every(Number.isFinite));
  assert.deepEqual([...a.x], [...b.x]);
  assert.ok(a.alpha <= 0.02);
});

test('Sim: linked nodes end up closer than unlinked ones', () => {
  const g = { nodes: Array.from({ length: 40 }, (_, i) => ({ id: i })), edges: [] };
  for (let i = 0; i < 19; i++) g.edges.push([i, i + 1]);
  for (let i = 20; i < 39; i++) g.edges.push([i, i + 1]);
  const s = new Sim(g);
  for (let k = 0; k < 400; k++) s.tick();
  const d = (i, j) => Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j]);
  let near = 0, far = 0;
  for (let i = 0; i < 19; i++) { near += d(i, i + 1); far += d(i, i + 20); }
  assert.ok(near < far, `${near} vs ${far}`);
});

test('Sim: pinned node stays, 2,000 nodes tick fast', () => {
  const n = 2000, g = { nodes: Array.from({ length: n }, (_, i) => ({ id: i })), edges: [] };
  for (let i = 1; i < n; i++) g.edges.push([i, Math.floor(Math.random() * i)]);
  const s = new Sim(g);
  s.pin(5, 10, 20);
  const ms = cpuMs(() => { for (let k = 0; k < 50; k++) s.tick(); }, 2000) / 50;
  assert.equal(s.x[5], 10); assert.equal(s.y[5], 20);
  assert.ok(ms < 40, `tick ${ms} ms`);
});

test('Sim: nearest finds the node under a point', () => {
  const s = new Sim(ring(5));
  s.x.set([0, 100, 200, 300, 400]); s.y.fill(0);
  assert.equal(s.nearest(205, 3, 20), 2);
  assert.equal(s.nearest(250, 100, 20), -1);
});
