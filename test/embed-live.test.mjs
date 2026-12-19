import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mayReplace } from '../src/core/hiddenGuard.mjs';
import { section } from '../src/core/links.mjs';

test('a base embed whose file holds hidden characters stays a link (base embed widget)', () => {
  const src = 'views:\n  - type: table\n    name: A' + String.fromCharCode(0x202e) + 'B\n';
  assert.equal(mayReplace(src, true), false);
  assert.equal(mayReplace('views:\n  - type: table\n    name: Shelf\n', true), true);
});

test('a note embed re-cut after the note changes shows the new section', () => {
  const v1 = '# A\none\n# B\ntwo\n', v2 = '# A\none\n# B\ntwo changed\n';
  assert.match(section(v1, 'B'), /two$/);
  assert.match(section(v2, 'B'), /two changed$/);
});
