// The MCP write step against other users, races and odd input: approvals folder rights, symlink swaps, encodings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CommitError, approvalsDir, commit, configure, decide, pending, proposal } from '../src/mcp/commit.mjs';
import { notPrivate, readOwn } from '../src/mcp/privateDir.mjs';
import { addCard } from '../src/mcp/boards.mjs';
import { appendToNote, createNote, renameNote, replaceText } from '../src/mcp/noteEdits.mjs';
import { getProperties } from '../src/mcp/properties.mjs';
import { ToolError } from '../src/mcp/files.mjs';
import { MAX_LINE, serve } from '../src/mcp/server.mjs';
import { mcpSetup } from '../src/mcp/setup.mjs';

const posix = process.platform === 'win32' ? { skip: 'POSIX modes and symlinks' } : {};
const tmp = n => mkdtempSync(join(tmpdir(), `gemd-${n}-`));
const mode = p => (statSync(p).mode & 0o777).toString(8);
function approving(v, onPoll, extra = {}) {
  const base = join(tmp('appr'), 'approvals');
  process.env.GEMD_APPROVALS_DIR = base;
  configure({ root: v, approve: true, timeoutMs: 400, poll: 5, onPoll, ...extra });
  return approvalsDir(v);
}
const note = (text = 'one\n') => { const v = tmp('v'); writeFileSync(join(v, 'A.md'), text); return v; };
const edit = v => replaceText(v, { path: 'A', old_text: 'one', new_text: 'two' });

test('approvals: the folder is 0700, its files 0600, ids cannot be guessed', posix, () => {
  const v = note(), seen = [];
  const dir = approving(v, (p, d) => {
    seen.push([mode(d), mode(join(d, p.id + '.json'))]);
    assert.match(p.id, /^\d+-[0-9a-f]{32}$/);
    decide(d, p.id, 'approve');
    seen.push(mode(join(d, p.id + '.decision')));
  });
  edit(v);
  assert.deepEqual(seen, [['700', '600'], '600']);
  // A folder an older version made with open rights is closed again.
  chmodSync(dir, 0o777);
  assert.equal(notPrivate(dir), '');
  assert.equal(mode(dir), '700');
  configure({});
});

test('approvals: a symlinked folder is refused on both sides, a symlinked or odd decision is ignored', posix, () => {
  const v = note(), other = tmp('other');
  let dir = approving(v, null);
  mkdirSync(join(dir, '..'), { recursive: true });
  symlinkSync(other, dir);
  assert.throws(() => edit(v), /approvals folder.*symlink/);
  assert.deepEqual(readdirSync(other), []);
  writeFileSync(join(other, 'x.json'), JSON.stringify(proposal([{ path: 'A.md', before: 'a', after: 'b' }], 't', 1000, 'x')));
  assert.deepEqual(pending(dir), []);
  assert.throws(() => decide(dir, 'x', 'approve'));
  const yes = join(other, 'yes');
  writeFileSync(yes, 'approve');
  dir = approving(v, (p, d) => { if (!existsSync(join(d, p.id + '.decision'))) symlinkSync(yes, join(d, p.id + '.decision')); });
  assert.throws(() => edit(v), /No answer/);
  assert.equal(readFileSync(join(v, 'A.md'), 'utf8'), 'one\n');
  assert.equal(readOwn(other), null);
  configure({});
});

test('approvals: a proposal that is malformed or renamed is not shown; the first answer counts', () => {
  const v = note(), dir = approving(v, null);
  mkdirSync(dir, { recursive: true });
  const good = proposal([{ path: 'A.md', before: 'a', after: 'b' }], 't', 1000, 'good');
  for (const [n, p] of [['good', good], ['bad1', { id: 'bad1' }], ['bad2', { ...good, id: 'bad2', changes: [] }], ['bad3', { ...good, id: '../x' }], ['bad4', good], ['bad5', null], ['bad6', { ...good, id: 'bad6', changes: [{ path: 5 }] }]])
    writeFileSync(join(dir, n + '.json'), JSON.stringify(p));
  assert.deepEqual(pending(dir).map(p => p.id), ['good']);
  decide(dir, 'good', 'reject');
  decide(dir, 'good', 'approve');
  assert.equal(readFileSync(join(dir, 'good.decision'), 'utf8'), 'reject');
  configure({});
});

test('approvals: a long edit is shown whole; one that cannot be is refused and never listed', () => {
  const p = proposal([{ path: 'A.md', before: '', after: 'x\n'.repeat(5000) + 'the end' }], 't', 1, 'i');
  assert.ok(p.changes[0].after.endsWith('the end') && !p.cut);
  const big = proposal([{ path: 'A.md', before: '', after: 'x'.repeat(2e6) }], 't', 1000, 'big');
  assert.equal(big.cut, true);
  const v = note(), dir = approving(v, (q, d) => decide(d, q.id, 'approve'));
  assert.throws(() => appendToNote(v, { path: 'A', text: 'x'.repeat(2e6) }), e => e instanceof CommitError && /too large to show for approval.*split/.test(e.message));
  assert.throws(() => createNote(v, { path: 'B', content: 'x'.repeat(2e6) }), /too large to show/);
  assert.equal(readFileSync(join(v, 'A.md'), 'utf8'), 'one\n');
  assert.ok(!existsSync(join(v, 'B.md')));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'big.json'), JSON.stringify(big));
  assert.deepEqual(pending(dir), []);
  configure({});
});

test('a file or folder swapped for a symlink during the wait is not written through', posix, () => {
  const out = tmp('out');
  writeFileSync(join(out, 'A.md'), 'one\n');
  let v = note();
  approving(v, (p, d) => { unlinkSync(join(v, 'A.md')); symlinkSync(join(out, 'A.md'), join(v, 'A.md')); decide(d, p.id, 'approve'); });
  assert.throws(() => edit(v), /outside the vault/);
  v = tmp('v2');
  mkdirSync(join(v, 'D'));
  writeFileSync(join(v, 'D', 'A.md'), 'one\n');
  const swap = (p, d) => { renameSync(join(v, 'D'), join(v, 'E')); symlinkSync(out, join(v, 'D')); decide(d, p.id, 'approve'); };
  approving(v, swap);
  assert.throws(() => edit(v), /outside the vault/);
  rmSync(join(v, 'D'));
  renameSync(join(v, 'E'), join(v, 'D'));
  approving(v, swap);
  assert.throws(() => renameNote(v, { path: 'D/A.md', new_path: 'B.md' }), /outside the vault/);
  assert.ok(!existsSync(join(v, 'B.md')));
  assert.equal(readFileSync(join(out, 'A.md'), 'utf8'), 'one\n');
  configure({});
});

test('a symlink that stays inside the vault still works', posix, () => {
  const v = note();
  symlinkSync(join(v, 'A.md'), join(v, 'B.md'));
  configure({ root: v });
  appendToNote(v, { path: 'B.md', text: 'more' });
  assert.equal(readFileSync(join(v, 'A.md'), 'utf8'), 'one\n\nmore\n');
  configure({});
});

test('several files: when one changed or is in the way, none is written', () => {
  const v = note(), abs = n => join(v, n);
  writeFileSync(abs('B.md'), 'b\n');
  const first = { path: 'A.md', abs: abs('A.md'), root: v, before: 'one\n', after: 'two\n' };
  assert.throws(() => commit([first, { path: 'B.md', abs: abs('B.md'), root: v, before: 'old\n', after: 'new\n' }]), /changed/);
  assert.throws(() => commit([first, { path: 'B.md', abs: abs('B.md'), root: v, before: null, after: 'new\n' }]), /already exists/);
  assert.equal(readFileSync(abs('A.md'), 'utf8'), 'one\n');
});

test('a note that is not UTF-8 is refused, not rewritten', () => {
  const v = tmp('v'), raw = Buffer.from([0x6f, 0x6e, 0x65, 0x20, 0xe9, 0x0a]);
  writeFileSync(join(v, 'A.md'), raw);
  assert.throws(() => edit(v), CommitError);
  assert.deepEqual(readFileSync(join(v, 'A.md')), raw);
});

test('create_note never replaces a board; card text cannot start a settings block', () => {
  const v = tmp('v'), b = '---\n\nkanban-plugin: board\n\n---\n\n## L\n\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%\n';
  writeFileSync(join(v, 'B.md'), b);
  assert.throws(() => createNote(v, { path: 'B.md', content: 'x', overwrite: true }), ToolError);
  assert.equal(readFileSync(join(v, 'B.md'), 'utf8'), b);
  addCard(v, { board: 'B', list: 'L', text: 'a\r%% kanban:settings\r```{}```' });
  assert.ok(!readFileSync(join(v, 'B.md'), 'utf8').includes('\r'));
});

test('properties named like object members are read as plain keys', () => {
  const v = note('---\nconstructor: a\ntoString: b\n__proto__: [c]\n---\n');
  const { properties } = getProperties(v, { path: 'A' });
  assert.equal(JSON.stringify(properties), '{"constructor":"a","toString":"b","__proto__":["c"]}');
  assert.equal({}.c, undefined);
});

test('the server refuses a message over the size limit and goes on', async () => {
  const input = new PassThrough(), output = new PassThrough(), got = [];
  output.on('data', d => got.push(...String(d).trim().split('\n').map(l => JSON.parse(l))));
  serve(tmp('v'), '1', input, output);
  input.write('{"x":"' + 'a'.repeat(MAX_LINE) + '"}\n');
  input.write('{"jsonrpc":"2.0","id":1,"method":"ping"}\n');
  input.end();
  await new Promise(r => setTimeout(r, 300));
  assert.equal(got[0].error.code, -32600);
  assert.equal(got[1].id, 1);
});

test('copy setup: no command when the folder name has control characters', () => {
  const esc = String.fromCharCode(27), c = String.fromCharCode(15);
  for (const s of [esc + '[201~', c, '\t']) assert.equal(mcpSetup('/m.js', '/v' + s, false).claude, null);
});
