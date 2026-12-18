import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasMd, withGemd, shouldAsk } from '../src/core/onboard.mjs';

test('withGemd points *.md at Gemd and keeps the other associations', () => {
  assert.deepEqual(withGemd(undefined, 'gemd.markdown'), { '*.md': 'gemd.markdown' });
  assert.deepEqual(withGemd({ '*.csv': 'csv.editor', '*.md': 'default' }, 'gemd.markdown'), { '*.csv': 'csv.editor', '*.md': 'gemd.markdown' });
  assert.deepEqual(withGemd([{ viewType: 'x', filenamePattern: '*.md' }], 'gemd.markdown'), { '*.md': 'gemd.markdown' });
  const old = { '*.png': 'imagePreview' };
  withGemd(old, 'gemd.markdown');
  assert.deepEqual(old, { '*.png': 'imagePreview' });
});

test('hasMd sees any *.md entry, also a folder glob or another editor', () => {
  assert.equal(hasMd(undefined), false);
  assert.equal(hasMd({ '*.csv': 'csv.editor' }), false);
  assert.equal(hasMd({ '*.md': 'default' }), true);
  assert.equal(hasMd({ '**/*.MD': 'gemd.markdown' }), true);
  assert.equal(hasMd({ '*.mdx': 'x' }), false);
});

test('shouldAsk: only in a vault, once, never after Never, not when *.md is set', () => {
  const base = { vault: true, assoc: {}, never: undefined, asked: undefined };
  assert.equal(shouldAsk(base), true);
  assert.equal(shouldAsk({ ...base, vault: false }), false);
  assert.equal(shouldAsk({ ...base, asked: true }), false);
  assert.equal(shouldAsk({ ...base, never: true }), false);
  assert.equal(shouldAsk({ ...base, assoc: { '*.md': 'default' } }), false);
});
