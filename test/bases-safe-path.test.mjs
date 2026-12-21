import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { checkNotePath } = createRequire(import.meta.url)('../src/host/bases/safePath.js');

const dir = mkdtempSync(join(tmpdir(), 'gemd-safe-'));
const root = join(dir, 'vault'),
  outside = join(dir, 'outside');
mkdirSync(join(root, 'Books'), { recursive: true });
mkdirSync(outside);
writeFileSync(join(root, 'Books', 'a.md'), '---\nx: 1\n---\n');
writeFileSync(join(outside, 'secret.md'), 'secret');
symlinkSync(join(outside, 'secret.md'), join(root, 'Books', 'link.md'));
symlinkSync(outside, join(root, 'Books', 'dir'));
const all = new Set(['Books/a.md', 'Books/link.md', '../outside/secret.md', '../x.md', `${outside}/secret.md`, 'Books/dir/secret.md', 'Books/a.txt', 'C:/x.md', 'Books\\a.md']);

test('a note the view returned, inside the vault, is allowed', () => {
  assert.equal(checkNotePath('Books/a.md', all, root), 'Books/a.md');
  assert.equal(checkNotePath('Books/a.md', new Set(['Books/a.md']), null), 'Books/a.md');
});

test('refused: not returned by the view, wrong extension, ../, absolute, drive letter, backslash', () => {
  assert.throws(() => checkNotePath('Books/b.md', all, root), /not part of this base/);
  assert.throws(() => checkNotePath('Books/a.txt', all, root), /not a Markdown/);
  assert.throws(() => checkNotePath('../x.md', all, root), /outside the vault/);
  assert.throws(() => checkNotePath('../outside/secret.md', all, root), /outside the vault/);
  assert.throws(() => checkNotePath(`${outside}/secret.md`, all, root), /outside the vault/);
  assert.throws(() => checkNotePath('C:/x.md', all, root), /outside the vault/);
  assert.throws(() => checkNotePath('Books\\a.md', all, root), /outside the vault/);
  assert.throws(() => checkNotePath(undefined, all, root), /not part of this base/);
});

test('refused: a symlinked note, or a note in a symlinked folder, that points outside the vault', () => {
  assert.throws(() => checkNotePath('Books/link.md', all, root), /outside the vault/);
  assert.throws(() => checkNotePath('Books/dir/secret.md', all, root), /outside the vault/);
});

const { notePlace } = createRequire(import.meta.url)('../src/mcp/files.mjs');

test('a place from the daily note settings: a note folder is fine, dot folders and symlinks to them are not', () => {
  mkdirSync(join(root, '.claude', 'commands'), { recursive: true });
  symlinkSync(join(root, '.claude'), join(root, 'Daily'));
  for (const ok of ['today.md', 'Books/a.md', 'New/2027/today.md']) assert.doesNotThrow(() => notePlace(root, ok), ok);
  for (const bad of ['.claude/commands/today.md', '.obsidian/x.md', 'node_modules/x.md', 'Daily/commands/x.md', 'Books/a.txt'])
    assert.throws(() => notePlace(root, bad), /not a place for a note/, bad);
  assert.throws(() => notePlace(root, 'Books/dir/x.md'), /outside the vault/);
});
