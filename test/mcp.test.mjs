// The MCP server: each tool on a temp copy of the starter vault, byte checks on board writes, the protocol, and a stdio smoke test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { buildSync } from 'esbuild';
import { ALL_TOOLS as TOOLS } from '../src/mcp/editTools.mjs';
import { searchNotes, readNote, backlinks } from '../src/mcp/notes.mjs';
import { listBoards, readBoard, addCard, moveCard, setCardDone } from '../src/mcp/boards.mjs';
import { ToolError } from '../src/mcp/files.mjs';
import { createServer, MODERN } from '../src/mcp/server.mjs';
import { mcpSetup, setupDoc } from '../src/mcp/setup.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, 'fixtures', 'vault');
const BOARD = 'Boards/Project Board.md';

function vault() {
  const dir = mkdtempSync(join(tmpdir(), 'gemd-mcp-'));
  cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}
const read = (v, p) => readFileSync(join(v, p), 'utf8');
const lines = s => s.split('\n');
const without = (arr, i) => arr.filter((_, k) => k !== i);
const settingsBlock = s => s.slice(s.indexOf('%% kanban:settings'));

// `after` is `before` with exactly one line added at index i.
function oneLineAdded(before, after) {
  const a = lines(before), b = lines(after);
  assert.equal(b.length, a.length + 1);
  const i = b.findIndex((l, k) => l !== a[k]);
  assert.deepEqual(without(b, i), a);
  return b[i];
}
// `after` is `before` with one line taken out and put back elsewhere.
function oneLineMoved(before, after) {
  const a = lines(before), b = lines(after), same = (x, y) => x.length === y.length && x.every((l, k) => l === y[k]);
  const ok = a.some((l, i) => b.some((m, j) => l === m && same(without(a, i), without(b, j))));
  assert.ok(ok && !same(a, b), 'exactly one line moved');
}

test('tools have names, descriptions and object schemas', () => {
  assert.deepEqual(TOOLS.map(t => t.name), ['search_notes', 'read_note', 'backlinks', 'list_boards', 'read_board', 'add_card', 'move_card', 'set_card_done',
    'create_note', 'append_to_note', 'replace_section', 'insert_after_line', 'replace_text', 'rename_note', 'get_properties', 'set_property', 'list_tasks', 'set_card_date', 'add_subtask', 'append_to_daily_note']);
  for (const t of TOOLS) {
    assert.match(t.name, /^[a-z_]+$/);
    assert.ok(t.description.length > 20);
    assert.equal(t.inputSchema.type, 'object');
    for (const r of t.inputSchema.required || []) assert.ok(t.inputSchema.properties[r], `${t.name}.${r}`);
  }
});

test('search_notes: file names first, then lines; every word must appear', () => {
  const v = vault();
  const r = searchNotes(v, { query: 'umbrella' });
  assert.deepEqual(r.results.map(x => [x.path, x.line]), [['Start Here.md', 5], ['Weather App.md', 3]]);
  assert.equal(searchNotes(v, { query: 'launch' }).results[0].match, 'title');
  assert.equal(searchNotes(v, { query: 'launch' }).results[0].path, 'Launch Checklist.md');
  assert.deepEqual(searchNotes(v, { query: 'rain threshold' }).results.map(x => `${x.path}:${x.line}`), ['Estimates.md:15', 'Estimates.md:17', 'Research.md:15']);
  const two = searchNotes(v, { query: 'the', limit: 2 });
  assert.equal(two.results.length, 2);
  assert.equal(two.more, true);
  assert.deepEqual(searchNotes(v, { query: 'yes', folder: 'Boards' }).results.map(x => x.path), [BOARD]);
  assert.throws(() => searchNotes(v, { query: '  ' }), ToolError);
  assert.throws(() => searchNotes(v, { query: 'x', folder: '..' }), /outside the vault/);
});

test('search_notes skips dot folders like .obsidian', () => {
  const v = vault();
  assert.equal(searchNotes(v, { query: 'attachmentFolderPath' }).results.length, 0);
});

test('read_note: by name, by path, one section, and a block', () => {
  const v = vault();
  assert.equal(readNote(v, { path: 'Research' }).content, read(v, 'Research.md'));
  assert.equal(readNote(v, { path: 'Research.md' }).path, 'Research.md');
  assert.equal(readNote(v, { path: 'Project Board' }).path, BOARD);
  assert.equal(readNote(v, { path: '[[Boards/Project Board|the board]]' }).path, BOARD);
  const goal = readNote(v, { path: 'Weather App', heading: 'Goal' });
  assert.ok(goal.content.startsWith('## Goal\n'));
  assert.ok(!goal.content.includes('## Notes'));
  assert.equal(readNote(v, { path: 'Weather App#Status' }).heading, 'Status');
  writeFileSync(join(v, 'Block.md'), 'one\nthe line ^abc\nthree\n');
  assert.equal(readNote(v, { path: 'Block', heading: '^abc' }).content, 'the line');
  assert.throws(() => readNote(v, { path: 'Weather App', heading: 'Nope' }), /Headings: Weather App, Goal, Notes, Status/);
  assert.throws(() => readNote(v, { path: 'Missing note' }), /No note named/);
});

test('paths outside the vault are refused, also through a symlink', () => {
  const v = vault();
  const outside = mkdtempSync(join(tmpdir(), 'gemd-out-'));
  writeFileSync(join(outside, 'secret.md'), 'secret');
  assert.throws(() => readNote(v, { path: '../secret.md' }), /outside the vault/);
  assert.throws(() => readNote(v, { path: join(outside, 'secret.md') }), /outside the vault/);
  symlinkSync(join(outside, 'secret.md'), join(v, 'link.md'));
  assert.throws(() => readNote(v, { path: 'link.md' }), /outside the vault/);
  assert.throws(() => addCard(v, { board: '../../x.md', list: 'Backlog', text: 'x' }), /outside the vault/);
  rmSync(outside, { recursive: true });
});

test('backlinks: wikilinks with headings and aliases, embeds, relative Markdown links; never the note itself', () => {
  const v = vault();
  mkdirSync(join(v, 'Sub'));
  writeFileSync(join(v, 'Sub', 'Rel.md'), 'See [the research](../Research.md#Data%20sources).\nAnd [[Research]] again\n');
  writeFileSync(join(v, 'Research2.md'), '[[Research2]] [[Researcher]]\n');
  const r = backlinks(v, { path: 'Research' });
  const at = r.backlinks.map(b => `${b.path}:${b.line}`);
  assert.ok(at.includes('Decisions.md:6'));
  assert.ok(at.includes('Sub/Rel.md:1'));
  assert.ok(at.includes('Sub/Rel.md:2'));
  assert.ok(at.includes(`${BOARD}:22`));
  assert.ok(!at.some(a => a.startsWith('Research.md') || a.startsWith('Research2.md')));
  const board = backlinks(v, { path: BOARD }).backlinks.map(b => b.path);
  assert.deepEqual([...new Set(board)], ['Daily/2026-12-17.md', 'Start Here.md', 'Weather App.md']);
  assert.ok(backlinks(v, { path: 'Weather App' }).backlinks.some(b => b.text.includes('![[Weather App#Goal]]')));
});

test('list_boards and read_board', () => {
  const v = vault();
  assert.deepEqual(listBoards(v).boards, [{ path: BOARD, lists: 3, cards: 7, open: 5 }]);
  const b = readBoard(v, { board: 'Project Board' });
  assert.deepEqual(b.lists.map(l => [l.index, l.title, l.cards.length]), [[0, 'Backlog', 3], [1, 'Doing', 2], [2, 'Done', 2]]);
  assert.deepEqual(b.lists[0].cards[2], { index: 2, text: 'Write the README @{2026-12-22}', done: false, date: '2026-12-22', time: undefined, tags: [], subtasks: undefined });
  assert.deepEqual(b.lists[1].cards[0].tags, ['#design']);
  assert.equal(b.lists[2].cards[0].done, true);
  assert.throws(() => readBoard(v, { board: 'Research' }), /not a Kanban board/);
});

test('add_card writes one new line, at the end or at a position; the settings block stays', () => {
  const v = vault();
  const before = read(v, BOARD);
  const r = addCard(v, { board: BOARD, list: 'doing', text: 'Pick colors @{2026-12-24}' });
  assert.deepEqual([r.list, r.index, r.card], ['Doing', 2, 'Pick colors @{2026-12-24}']);
  const after = read(v, BOARD);
  assert.equal(oneLineAdded(before, after), '- [ ] Pick colors @{2026-12-24}');
  assert.equal(settingsBlock(after), settingsBlock(before));
  assert.deepEqual(readBoard(v, { board: BOARD }).lists[1].cards.map(c => c.index), [0, 1, 2]);
  const top = addCard(v, { board: BOARD, list: 'Backlog', text: 'First\nthing', position: 0 });
  assert.deepEqual([top.index, top.card], [0, 'First thing']);
  assert.equal(oneLineAdded(after, read(v, BOARD)), '- [ ] First thing');
  assert.throws(() => addCard(v, { board: BOARD, list: 'Nope', text: 'x' }), /No list "Nope". Lists: Backlog; Doing; Done/);
  assert.throws(() => addCard(v, { board: BOARD, list: 'Doing', text: ' ' }), /text is required/);
});

test('add_card follows the board setting to add at the top', () => {
  const v = vault();
  const p = join(v, BOARD);
  writeFileSync(p, read(v, BOARD).replace('{"kanban-plugin":"board",', '{"kanban-plugin":"board","new-card-insertion-method":"prepend",'));
  assert.equal(addCard(v, { board: BOARD, list: 'Backlog', text: 'Up top' }).index, 0);
});

test('add_card and move_card on a board with no final line break start a new line', () => {
  const v = vault();
  const p = join(v, 'Bare.md');
  writeFileSync(p, '---\nkanban-plugin: board\n---\n\n## Todo\n\n- [ ] One\n\n## Done\n\n- [ ] Two');
  const r = addCard(v, { board: 'Bare.md', list: 'Done', text: 'Three' });
  assert.deepEqual([r.index, r.card], [1, 'Three']);
  assert.equal(read(v, 'Bare.md'), '---\nkanban-plugin: board\n---\n\n## Todo\n\n- [ ] One\n\n## Done\n\n- [ ] Two\n- [ ] Three\n');
  const e = addCard(v, { board: 'Bare.md', list: 'Done', text: 'Four', position: 9 });
  assert.equal(e.card, 'Four');
  moveCard(v, { board: 'Bare.md', card: 'One', to_list: 'Done' });
  assert.equal(read(v, 'Bare.md'), '---\nkanban-plugin: board\n---\n\n## Todo\n\n\n## Done\n\n- [ ] Two\n- [ ] Three\n- [ ] Four\n- [ ] One\n');
});

test('move_card moves only the card line, by text or index, and keeps the settings block', () => {
  const v = vault();
  const before = read(v, BOARD);
  const r = moveCard(v, { board: BOARD, card: 'sketch the page', to_list: 'Backlog', position: 1 });
  assert.deepEqual([r.from, r.to, r.index, r.changed], ['Doing', 'Backlog', 1, true]);
  const after = read(v, BOARD);
  oneLineMoved(before, after);
  assert.equal(settingsBlock(after), settingsBlock(before));
  assert.equal(readBoard(v, { board: BOARD }).lists[0].cards[1].text, 'Sketch the page layout #design @{2026-12-20}');
  // And back by index: the file is byte for byte the original again.
  moveCard(v, { board: BOARD, list: 'Backlog', card_index: 1, to_list: 'Doing', position: 0 });
  assert.equal(read(v, BOARD), before);
  // Already there: nothing written.
  assert.equal(moveCard(v, { board: BOARD, card: 'Sketch the page layout', to_list: 'Doing', position: 0 }).changed, false);
  assert.equal(read(v, BOARD), before);
});

test('move_card refuses unclear cards and takes subtasks along', () => {
  const v = vault();
  assert.throws(() => moveCard(v, { board: BOARD, card: 'the', to_list: 'Done' }), /matches \d+ cards/);
  assert.throws(() => moveCard(v, { board: BOARD, card: 'nothing like it', to_list: 'Done' }), /No card matching/);
  assert.throws(() => moveCard(v, { board: BOARD, card_index: 0, to_list: 'Done' }), /card_index needs list/);
  assert.throws(() => moveCard(v, { board: BOARD, list: 'Doing', card_index: 9, to_list: 'Done' }), /No card 9 in Doing; it has 2 cards/);
  const p = join(v, BOARD);
  writeFileSync(p, read(v, BOARD).replace('- [ ] Dark mode #design\n', '- [ ] Dark mode #design\n\t- [ ] colors\n\t- [x] toggle\n'));
  const before = read(v, BOARD);
  moveCard(v, { board: BOARD, card: 'Dark mode', to_list: 'Doing' });
  const after = read(v, BOARD);
  assert.equal(after.length, before.length);
  assert.ok(after.includes('- [ ] Cache calls for 30 minutes, see [[Estimates]]\n- [ ] Dark mode #design\n\t- [ ] colors\n\t- [x] toggle\n'));
  assert.deepEqual(readBoard(v, { board: BOARD }).lists[1].cards[2].subtasks, [{ text: 'colors', done: false }, { text: 'toggle', done: true }]);
});

test('move_card into a list marked complete ticks the card, like the board', () => {
  const v = vault();
  const p = join(v, BOARD);
  writeFileSync(p, read(v, BOARD).replace('"list-collapse"', '"complete-lists":["Done"],"list-collapse"'));
  const before = read(v, BOARD);
  const r = moveCard(v, { board: BOARD, card: 'Dark mode', to_list: 'Done' });
  assert.equal(r.done, true);
  const after = read(v, BOARD);
  assert.equal(after.replace('- [x] Dark mode', '- [ ] Dark mode').length, before.length);
  assert.ok(after.includes('- [x] Show Yes or No for one city\n- [x] Dark mode #design\n'));
});

test('set_card_done changes one character, and nothing when it is already so', () => {
  const v = vault();
  const before = read(v, BOARD);
  const r = setCardDone(v, { board: BOARD, card: 'Dark mode', done: true });
  assert.deepEqual([r.list, r.changed, r.line], ['Backlog', true, 10]);
  const after = read(v, BOARD);
  const diff = [...before].map((ch, i) => ch !== after[i] ? i : -1).filter(i => i >= 0);
  assert.equal(after.length, before.length);
  assert.equal(diff.length, 1);
  assert.equal(after[diff[0]], 'x');
  assert.equal(setCardDone(v, { board: BOARD, card: 'Dark mode', done: true }).changed, false);
  setCardDone(v, { board: BOARD, list: 'Backlog', card_index: 1, done: false });
  assert.equal(read(v, BOARD), before);
  assert.throws(() => setCardDone(v, { board: BOARD, card: 'Dark mode' }), /done must be true or false/);
});

test('set_card_done gives a plain `- card` line a checkbox', () => {
  const v = vault();
  writeFileSync(join(v, BOARD), read(v, BOARD).replace('- [ ] Dark mode', '- Dark mode'));
  setCardDone(v, { board: BOARD, card: 'Dark mode', done: true });
  assert.ok(read(v, BOARD).includes('\n- [x] Dark mode #design\n'));
});

test('CRLF boards with a BOM keep their line ends and BOM through add, move and tick', () => {
  const v = vault();
  const crlf = '\uFEFF' + read(v, BOARD).replace(/\n/g, '\r\n');
  writeFileSync(join(v, BOARD), crlf);
  addCard(v, { board: BOARD, list: 'Doing', text: 'New one' });
  moveCard(v, { board: BOARD, card: 'Dark mode', to_list: 'Done', position: 0 });
  setCardDone(v, { board: BOARD, card: 'Dark mode', done: true });
  const out = read(v, BOARD);
  assert.ok(out.startsWith('\uFEFF---\r\n'));
  assert.equal(out.replace(/\r\n/g, '').includes('\n'), false, 'every line end is CRLF');
  assert.ok(out.includes('- [ ] Cache calls for 30 minutes, see [[Estimates]]\r\n- [ ] New one\r\n'));
  assert.ok(out.includes('## Done\r\n\r\n- [x] Dark mode #design\r\n- [x] Compare'));
  assert.equal(settingsBlock(out), settingsBlock(crlf));
  // Only the touched lines differ from the original.
  const a = crlf.split('\r\n'), b = out.split('\r\n');
  assert.equal(b.length, a.length + 1);
});

test('protocol: legacy initialize, modern per-request _meta, discover, errors', () => {
  const v = vault();
  const { handle } = createServer(v, '9.9.9');
  const meta = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientCapabilities': {} };
  // Modern client.
  const disc = handle({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: { _meta: meta } });
  assert.equal(disc.result.resultType, 'complete');
  assert.ok(disc.result.supportedVersions.includes(MODERN));
  assert.deepEqual(disc.result._meta['io.modelcontextprotocol/serverInfo'], { name: 'gemd', title: 'Gemd vault', version: '9.9.9' });
  const list = handle({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: { _meta: meta } });
  assert.equal(list.result.tools.length, 20);
  assert.equal(list.result.tools[0].run, undefined);
  const bad = handle({ jsonrpc: '2.0', id: 3, method: 'tools/list', params: { _meta: { ...meta, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' } } });
  assert.equal(bad.error.code, -32022);
  assert.equal(bad.error.data.requested, '1900-01-01');
  assert.equal(handle({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': MODERN } } }).error.code, -32602);
  // No version and no initialize.
  assert.equal(handle({ jsonrpc: '2.0', id: 5, method: 'tools/list' }).error.code, -32602);
  // Legacy client.
  const init = handle({ jsonrpc: '2.0', id: 6, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(handle({ jsonrpc: '2.0', id: 7, method: 'initialize', params: { protocolVersion: '2099-01-01' } }).result.protocolVersion, '2025-11-25');
  assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  const l2 = handle({ jsonrpc: '2.0', id: 8, method: 'tools/list' });
  assert.equal(l2.result.resultType, undefined);
  assert.equal(l2.result.tools.length, 20);
  // Tool calls.
  const ok = handle({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'list_boards', arguments: {} } });
  assert.equal(ok.result.isError, false);
  assert.deepEqual(JSON.parse(ok.result.content[0].text), ok.result.structuredContent);
  const note = handle({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'read_note', arguments: { path: 'Research' } } });
  assert.equal(note.result.content[0].text, read(v, 'Research.md'));
  const err = handle({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'read_note', arguments: { path: '../../etc/passwd' } } });
  assert.equal(err.result.isError, true);
  assert.match(err.result.content[0].text, /outside the vault/);
  assert.equal(handle({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'nope' } }).error.code, -32602);
  assert.equal(handle({ jsonrpc: '2.0', id: 13, method: 'resources/list' }).error.code, -32601);
  assert.equal(handle({ id: 14 }).error.code, -32600);
  assert.deepEqual(handle({ jsonrpc: '2.0', id: 15, method: 'ping' }).result, {});
});

test('copy setup: the Claude Code command and the Cursor JSON', () => {
  const s = mcpSetup('/ext/dist/mcp.js', '/home/me/My Vault', false);
  assert.equal(s.claude, "claude mcp add gemd -- node '/ext/dist/mcp.js' '/home/me/My Vault'");
  assert.deepEqual(JSON.parse(s.cursor), { mcpServers: { gemd: { command: 'node', args: ['/ext/dist/mcp.js', '/home/me/My Vault'] } } });
  const doc = setupDoc(s);
  assert.ok(doc.includes(s.claude) && doc.includes(s.cursor));
  const w = mcpSetup('C:\\Users\\me\\.vscode\\ext\\dist\\mcp.js', 'D:\\Vault', true);
  assert.equal(w.claude, 'claude mcp add gemd -- node "C:\\Users\\me\\.vscode\\ext\\dist\\mcp.js" "D:\\Vault"');
  assert.deepEqual(JSON.parse(w.cursor).mcpServers.gemd.args, ['C:\\Users\\me\\.vscode\\ext\\dist\\mcp.js', 'D:\\Vault']);
});

test('copy setup: a folder name never runs as a shell command', () => {
  const evil = "/home/me/x'; touch /tmp/pwned; echo '$(id)`id`";
  const s = mcpSetup('/ext/dist/mcp.js', evil, false);
  assert.equal(s.claude, `claude mcp add gemd -- node '/ext/dist/mcp.js' '/home/me/x'\\''; touch /tmp/pwned; echo '\\''$(id)\`id\`'`);
  for (const bad of ['C:\\a"&calc', 'C:\\%PATH%', 'C:\\a$(x)', 'C:\\a`b']) assert.equal(mcpSetup('C:\\m.js', bad, true).claude, null);
  assert.equal(mcpSetup('/m.js', '/a\nb', false).claude, null);
  assert.ok(setupDoc(mcpSetup('C:\\m.js', 'C:\\a&b', true)).includes('not shown'));
});

test('stdio smoke test: node dist/mcp.js <vault> answers initialize, tools/list and tools/call add_card', async () => {
  const root = join(HERE, '..');
  buildSync({ entryPoints: [join(root, 'src', 'mcp', 'cli.mjs')], bundle: true, platform: 'node', outfile: join(root, 'dist', 'mcp.js'), define: { GEMD_VERSION: '"test"' }, logLevel: 'silent' });
  const v = vault();
  const before = read(v, BOARD);
  const child = spawn(process.execPath, [join(root, 'dist', 'mcp.js'), v], { stdio: ['pipe', 'pipe', 'pipe'] });
  const answers = [];
  let buf = '';
  const got = new Promise((resolve, reject) => {
    child.stdout.on('data', d => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { answers.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
      if (answers.length === 3) resolve();
    });
    child.on('exit', code => reject(new Error('server exited ' + code)));
    setTimeout(() => reject(new Error('timeout')), 5000);
  });
  const send = m => child.stdin.write(JSON.stringify(m) + '\n');
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'add_card', arguments: { board: 'Project Board', list: 'Backlog', text: 'From the smoke test' } } });
  await got;
  child.kill();
  assert.deepEqual(answers.map(a => a.id), [1, 2, 3]);
  assert.equal(answers[0].result.protocolVersion, '2025-11-25');
  assert.equal(answers[0].result.serverInfo.version, 'test');
  assert.deepEqual(answers[1].result.tools.map(t => t.name), TOOLS.map(t => t.name));
  assert.equal(answers[1].result.tools.length, 20);
  assert.equal(answers[2].result.isError, false);
  assert.equal(oneLineAdded(before, read(v, BOARD)), '- [ ] From the smoke test');
});
