import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
    assert.ok(ms >= 900 && ms < 10000, `took ${ms} ms`);
    const next = await r.run({ source: ok }, notes, 1);
    assert.deepEqual(names(next), ['A', 'B'], 'a fresh worker answers the next request');
  } finally {
    r.stop();
  }
});

test('without the test switch the same pattern is refused up front, inside the view', async () => {
  const r = createRunner(WORKER, { timeoutMs: 10000 });
  const evil = `formulas:\n  x: '"${'a'.repeat(48)}b".replace(/(a|aa)+$/, "")'\nviews:\n  - type: table\n    order: [file.name, formula.x]\n`;
  try {
    const out = await r.run({ source: evil }, notes, 1);
    assert.ok(!out.tooComplex, 'refused by the filter, not stopped by the clock');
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

// A worker that needs longer to start than a base may take to evaluate, like on a slow machine.
test('a slow start does not count as a complex base; a start that never comes ends with its own message', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gemd-worker-')),
    late = join(dir, 'late.js'),
    never = join(dir, 'never.js');
  writeFileSync(late, `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);\nrequire(${JSON.stringify(WORKER)});\n`);
  writeFileSync(never, 'setInterval(() => {}, 1000);\n');
  const a = createRunner(late, { timeoutMs: 400 }),
    b = createRunner(never, { startMs: 200 });
  try {
    assert.deepEqual(names(await a.run({ source: ok }, notes, 1)), ['A', 'B']);
    const out = await b.run({ source: ok }, notes, 1);
    assert.ok(!out.tooComplex);
    assert.match(out.error, /did not start in time/);
  } finally {
    a.stop();
    b.stop();
  }
});
