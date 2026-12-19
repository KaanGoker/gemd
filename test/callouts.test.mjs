import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calloutHead, isClosed } from '../src/core/callouts.mjs';

test('callout heads read type, fold sign and title', () => {
  assert.deepEqual(calloutHead('> [!note]'), { type: 'note', fold: '', title: '', marker: 0 });
  assert.deepEqual(calloutHead('> [!note]- Why'), { type: 'note', fold: '-', title: 'Why', marker: 1 });
  assert.deepEqual(calloutHead('>[!Tip]+'), { type: 'Tip', fold: '+', title: '', marker: 1 });
  assert.equal(calloutHead('> [!warning]-   ').title, '');
});

test('lines that are not callout heads', () => {
  for (const l of ['> quote', '> [!]', '> [!note', 'text [!note]-', '> > [!note]-', '']) assert.equal(calloutHead(l), null, l);
});

test('closed: the sign sets the start, a flip reverses it, no sign never folds', () => {
  assert.equal(isClosed('-', false), true);
  assert.equal(isClosed('-', true), false);
  assert.equal(isClosed('+', false), false);
  assert.equal(isClosed('+', true), true);
  assert.equal(isClosed('', false), false);
  assert.equal(isClosed('', true), false);
});

import { mayReplace } from '../src/core/hiddenGuard.mjs';
test('a closed callout body with hidden characters is flagged (callout widget)', () => {
  const body = '> pass' + String.fromCharCode(0x202e) + 'word\n> more';
  assert.equal(mayReplace(body, true), false);
  assert.equal(mayReplace('> plain\n> text', true), true);
  assert.equal(mayReplace(body, false), true);
});
