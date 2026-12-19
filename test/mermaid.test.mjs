import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fenceBody, hasFence } from '../src/core/fence.mjs';
import { mayReplace } from '../src/core/hiddenGuard.mjs';

test('fenceBody returns the text between the fences of that language', () => {
  assert.equal(fenceBody(['```mermaid', 'graph TD', 'A-->B', '```'], 'mermaid'), 'graph TD\nA-->B');
  assert.equal(fenceBody(['~~~mermaid', 'graph TD', '~~~'], 'mermaid'), 'graph TD');
  assert.equal(fenceBody(['```Mermaid', 'x'], 'mermaid'), 'x');
  assert.equal(fenceBody(['```js', 'x', '```'], 'mermaid'), null);
  assert.equal(fenceBody(['```mermaid extra', 'x', '```'], 'mermaid'), null);
  assert.equal(fenceBody(['````mermaid', '```', 'x', '````'], 'mermaid'), '```\nx');
  assert.equal(fenceBody([], 'mermaid'), null);
});

test('hasFence finds a block without parsing the note', () => {
  assert.equal(hasFence('a\n```mermaid\nx\n```\n', 'mermaid'), true);
  assert.equal(hasFence('a\n```js\nx\n```\n', 'mermaid'), false);
  assert.equal(hasFence('mermaid\n', 'mermaid'), false);
  assert.equal(hasFence('x'.repeat(200000), 'mermaid'), false);
});

test('a mermaid block with hidden characters stays source (mermaid widget)', () => {
  const bad = '```mermaid\ngraph TD\nA[pass' + String.fromCharCode(0x200b) + 'word]-->B\n```';
  assert.equal(mayReplace(bad, true), false);
  assert.equal(mayReplace('```mermaid\ngraph TD\nA-->B\n```', true), true);
});
