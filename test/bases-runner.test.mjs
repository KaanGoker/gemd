import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { makeNote } from '../src/core/bases/note.mjs';
import { evaluate } from '../src/core/bases/evaluate.mjs';

const { createRunner } = createRequire(import.meta.url)('../src/host/bases/runner.js');
const WORKER = fileURLToPath(new URL('../src/host/bases/worker.js', import.meta.url));
const notes = [
  makeNote({ path: 'A.md', text: '---\nrating: 5\n---\n', mtime: 1 }),
  makeNote({ path: 'B.md', text: '---\nrating: 3\n---\n', mtime: 1 }),
];
const ok = 'views:\n  - type: table\n    order: [file.name, rating]\n';
const names = out => out.result.groups.flatMap(g => g.rows.map(r => r.title));

test('the worker answers a base, and a second request reuses the notes it already holds', async () => {
  const r = createRunner(WORKER);
  try {
    assert.deepEqual(names(await r.run({ source: ok }, notes, 1)), ['A', 'B']);
    const sort = { id: 'note.rating', dir: 'ASC' };
    assert.deepEqual(names(await r.run({ source: ok, sort }, notes, 1)), ['B', 'A']);
    assert.deepEqual(names(await r.run({ source: ok }, [notes[0]], 2)), ['A'], 'a new notes version is sent again');
    assert.match((await r.run({ source: 'views: [unclosed' }, notes, 2)).error, /./, 'a bad base is an error, not a crash');
  } finally {
    r.stop();
  }
});

// A pattern that gets past every filter and runs for ever; only the hard deadline can stop it. The test switch
// turns the pattern filter off inside the worker.
test('a catastrophic regular expression is stopped at the deadline, and the next render works', async () => {
  const r = createRunner(WORKER, { timeoutMs: 1000, workerEnv: { GEMD_BASES_TEST_UNSAFE: '1' } });
  const evil = `formulas:\n  x: '"${'a'.repeat(48)}b".replace(/(a|aa)+$/, "")'\nviews:\n  - type: table\n    order: [file.name, formula.x]\n`;
  try {
    const t0 = Date.now(),
      out = await r.run({ source: evil }, notes, 1),
      ms = Date.now() - t0;
    assert.equal(out.tooComplex, true);
    assert.match(out.error, /too complex to evaluate/);
    assert.ok(ms >= 900 && ms < 1500, `took ${ms} ms`);
    const t1 = Date.now(),
      next = await r.run({ source: ok }, notes, 1);
    assert.deepEqual(names(next), ['A', 'B'], 'a fresh worker answers the next request');
    assert.ok(Date.now() - t1 < 800);
  } finally {
    r.stop();
  }
});

test('without the test switch the same pattern is refused up front, inside the view', async () => {
  const r = createRunner(WORKER);
  const evil = `formulas:\n  x: '"${'a'.repeat(48)}b".replace(/(a|aa)+$/, "")'\nviews:\n  - type: table\n    order: [file.name, formula.x]\n`;
  try {
    const t0 = Date.now(),
      out = await r.run({ source: evil }, notes, 1);
    assert.ok(Date.now() - t0 < 500);
    assert.equal(out.result.groups[0].rows[0].cells[1].t, 'unsupported');
  } finally {
    r.stop();
  }
});

test('replace treats the replacement literally: $& and $1 never expand', () => {
  const ctx = { note: notes[0], thisNote: null, now: 0, formulas: {}, cache: new Map(), find: () => null };
  assert.equal(evaluate('"abc".replace(/b/, "[$&]")', ctx), 'a[$&]c');
  assert.equal(evaluate('"abc".replace(/(b)/, "$1$1")', ctx), 'a$1$1c');
  assert.equal(evaluate('"abc".replace("b", "$&")', ctx), 'a$&c');
  assert.equal(evaluate('"abc".replace(/b/, "$`")', ctx), 'a$`c');
});
