// The write tools of the MCP server on a temp copy of the starter vault: byte checks that only the intended bytes change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ToolError } from '../src/mcp/files.mjs';
import { configure } from '../src/mcp/commit.mjs';
import { createNote, appendToNote, replaceSection, insertAfterLine, replaceText, renameNote } from '../src/mcp/noteEdits.mjs';
import { getProperties, setProperty } from '../src/mcp/properties.mjs';
import { listTasks, setCardDate, addSubtask, appendToDailyNote } from '../src/mcp/taskEdits.mjs';
import { EDIT_TOOLS } from '../src/mcp/editTools.mjs';
import { Doc } from '../src/mcp/doc.mjs';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vault');
const BOARD = 'Boards/Project Board.md';
configure({});
function vault() { const d = mkdtempSync(join(tmpdir(), 'gemd-edit-')); cpSync(FIXTURE, d, { recursive: true }); return d; }
const read = (v, p) => readFileSync(join(v, p), 'utf8');
const put = (v, p, s) => { mkdirSync(dirname(join(v, p)), { recursive: true }); writeFileSync(join(v, p), s); };
const settings = s => s.slice(s.indexOf('%% kanban:settings'));

test('every edit tool has a name, a schema and an agent description', () => {
  assert.deepEqual(EDIT_TOOLS.map(t => t.name), ['create_note', 'append_to_note', 'replace_section', 'insert_after_line', 'replace_text', 'rename_note', 'get_properties', 'set_property', 'list_tasks', 'set_card_date', 'add_subtask', 'append_to_daily_note']);
  for (const t of EDIT_TOOLS) {
    assert.equal(t.inputSchema.type, 'object');
    assert.ok(t.description.length > 60, t.name);
    for (const r of t.inputSchema.required || []) assert.ok(t.inputSchema.properties[r], `${t.name}.${r}`);
  }
});

test('Doc maps offsets through BOM and CRLF', () => {
  const d = new Doc('\uFEFFa\r\nb\r\n');
  assert.equal(d.text, 'a\nb\n');
  assert.equal(d.eol, '\r\n');
  assert.equal(d.apply([{ from: 2, to: 2, insert: 'x\n' }]), '\uFEFFa\r\nx\r\nb\r\n');
});

test('create_note: makes folders, refuses an existing note, overwrite replaces, refuses non-md and outside paths', () => {
  const v = vault();
  assert.deepEqual(createNote(v, { path: 'New/Deep/Idea', content: '# Idea\n\ntext' }), { path: 'New/Deep/Idea.md', created: true, overwritten: false });
  assert.equal(read(v, 'New/Deep/Idea.md'), '# Idea\n\ntext\n');
  const before = read(v, 'Research.md');
  assert.throws(() => createNote(v, { path: 'research.md', content: 'x' }), /already exists/);
  assert.equal(read(v, 'Research.md'), before);
  assert.equal(createNote(v, { path: 'Research.md', content: 'new\n', overwrite: true }).overwritten, true);
  assert.equal(read(v, 'Research.md'), 'new\n');
  assert.throws(() => createNote(v, { path: 'a.txt' }), /not a Markdown note/);
  assert.throws(() => createNote(v, { path: '../x.md' }), /valid note path/);
  assert.throws(() => createNote(v, { path: '.hidden/x.md' }), /hidden/);
  const out = mkdtempSync(join(tmpdir(), 'gemd-out-'));
  symlinkSync(out, join(v, 'Link'));
  assert.throws(() => createNote(v, { path: 'Link/x.md' }), /outside the vault/);
  assert.ok(!existsSync(join(out, 'x.md')));
});

test('append_to_note: end of file, and end of a section; paragraphs and lists spaced right', () => {
  const v = vault();
  const w = read(v, 'Weather App.md');
  const r = appendToNote(v, { path: 'Weather App', text: '- [[Wind]]: later.', heading: 'Notes' });
  assert.equal(read(v, 'Weather App.md'), w.replace('- Board: [[Boards/Project Board|Project Board]]\n', '- Board: [[Boards/Project Board|Project Board]]\n- [[Wind]]: later.\n'));
  assert.equal(r.line, 19);
  appendToNote(v, { path: 'Weather App', text: 'A closing paragraph.' });
  assert.equal(read(v, 'Weather App.md').endsWith('The page layout is in progress.\n\nA closing paragraph.\n'), true);
  // a note without a final line break, CRLF
  put(v, 'Crlf.md', '# T\r\n\r\n## A\r\nline\r\n\r\n## B\r\nend');
  appendToNote(v, { path: 'Crlf', text: 'x\ny', heading: 'A' });
  assert.equal(read(v, 'Crlf.md'), '# T\r\n\r\n## A\r\nline\r\n\r\nx\r\ny\r\n\r\n## B\r\nend');
  appendToNote(v, { path: 'Crlf', text: 'tail' });
  assert.equal(read(v, 'Crlf.md').endsWith('## B\r\nend\r\n\r\ntail\r\n'), true);
  assert.throws(() => appendToNote(v, { path: 'Weather App', text: 'x', heading: 'Nope' }), /Headings: /);
  assert.throws(() => appendToNote(v, { path: BOARD, text: 'x' }), /Kanban board/);
  assert.throws(() => appendToNote(v, { path: 'Weather App', text: '  ' }), /empty/);
});

test('append_to_note: a section that is empty gets the text under its heading; sub-sections belong to the section', () => {
  const v = vault();
  put(v, 'S.md', '# T\n\n## Empty\n\n## Next\ntext\n### Sub\nsub text\n\n## Last\n');
  appendToNote(v, { path: 'S', text: 'in empty', heading: 'Empty' });
  assert.equal(read(v, 'S.md'), '# T\n\n## Empty\n\nin empty\n\n## Next\ntext\n### Sub\nsub text\n\n## Last\n');
  appendToNote(v, { path: 'S', text: 'after sub', heading: 'Next' });
  assert.equal(read(v, 'S.md'), '# T\n\n## Empty\n\nin empty\n\n## Next\ntext\n### Sub\nsub text\n\nafter sub\n\n## Last\n');
  put(v, 'D.md', '## Dup\na\n## Dup\nb\n');
  assert.throws(() => appendToNote(v, { path: 'D', text: 'x', heading: 'Dup' }), /More than one heading/);
});

test('replace_section: body replaced, heading and everything else byte-identical', () => {
  const v = vault();
  const w = read(v, 'Weather App.md');
  replaceSection(v, { path: 'Weather App', heading: 'Status', new_body: 'All **good**.\nNext line.' });
  assert.equal(read(v, 'Weather App.md'), w.replace('> [!info] This week\n> The data source is chosen. The page layout is in progress.', 'All **good**.\nNext line.'));
  const g = read(v, 'Weather App.md');
  replaceSection(v, { path: 'Weather App', heading: '## Goal', new_body: '\nShort goal.\n\n' });
  assert.equal(read(v, 'Weather App.md'), g.replace(/Open the page[\s\S]*Settings can wait until someone asks for them\./, 'Short goal.'));
  assert.throws(() => replaceSection(v, { path: 'Weather App', heading: 'Notes', new_body: '## Other\nx' }), /would end the section/);
  put(v, 'E.md', '## A\n## B\ntext\n');
  replaceSection(v, { path: 'E', heading: 'A', new_body: 'now' });
  assert.equal(read(v, 'E.md'), '## A\n\nnow\n\n## B\ntext\n');
  const kept = read(v, 'E.md');
  assert.equal(replaceSection(v, { path: 'E', heading: 'A', new_body: 'now' }).changed, false);
  assert.equal(read(v, 'E.md'), kept);
});

test('insert_after_line and replace_text: unique anchors only, with clear errors', () => {
  const v = vault();
  const l = read(v, 'Launch Checklist.md');
  insertAfterLine(v, { path: 'Launch Checklist', anchor: 'Show the hour the rain starts', text: '- [ ] Show the minute' });
  assert.equal(read(v, 'Launch Checklist.md'), l.replace('- [ ] Show the hour the rain starts\n', '- [ ] Show the hour the rain starts\n- [ ] Show the minute\n'));
  assert.throws(() => insertAfterLine(v, { path: 'Launch Checklist', anchor: 'Show', text: 'x' }), /is on \d+ lines/);
  assert.throws(() => insertAfterLine(v, { path: 'Launch Checklist', anchor: 'Not there', text: 'x' }), /not in Launch Checklist.md/);
  const m = read(v, 'Launch Checklist.md');
  replaceText(v, { path: 'Launch Checklist', old_text: 'Works on a phone screen', new_text: 'Works on a phone' });
  assert.equal(read(v, 'Launch Checklist.md'), m.replace('phone screen', 'phone'));
  assert.throws(() => replaceText(v, { path: 'Launch Checklist', old_text: '- [ ] ', new_text: '- [x] ' }), /appears \d+ times/);
  assert.throws(() => replaceText(v, { path: 'Launch Checklist', old_text: 'zzz', new_text: '' }), /not in/);
  put(v, 'NoBreak.md', 'one\ntwo');
  insertAfterLine(v, { path: 'NoBreak', anchor: 'two', text: 'three' });
  assert.equal(read(v, 'NoBreak.md'), 'one\ntwo\nthree\n');
  assert.throws(() => replaceText(v, { path: BOARD, old_text: 'Dark mode', new_text: 'x' }), /Kanban board/);
});

test('rename_note: every wikilink and Markdown link follows; code stays; the settings block is safe', () => {
  const v = vault();
  put(v, 'Sub/Rel.md', 'See [the research](../Research.md#Data%20sources) and [[Research#Goal|go]].\n\n```\n[[Research]]\n```\nInline `[[Research]]` code.\n');
  const all = ['Start Here.md', 'Weather App.md', 'Decisions.md', 'Estimates.md', 'Launch Checklist.md', BOARD, 'Daily/2026-12-17.md', 'Sub/Rel.md'];
  const before = Object.fromEntries(all.map(p => [p, read(v, p)]));
  const research = read(v, 'Research.md');
  const r = renameNote(v, { path: 'Research', new_path: 'Notes/Findings' });
  assert.equal(r.to, 'Notes/Findings.md');
  assert.ok(!existsSync(join(v, 'Research.md')));
  assert.equal(read(v, 'Notes/Findings.md'), research);
  assert.equal(read(v, 'Decisions.md'), before['Decisions.md'].replace('[[Research#Data sources]]', '[[Findings#Data sources]]').replace('[[Research#Open questions]]', '[[Findings#Open questions]]'));
  assert.equal(read(v, 'Sub/Rel.md'), before['Sub/Rel.md'].replace('(../Research.md#Data%20sources)', '(../Notes/Findings.md#Data%20sources)').replace('[[Research#Goal|go]]', '[[Findings#Goal|go]]'));
  assert.equal(settings(read(v, BOARD)), settings(before[BOARD]));
  assert.equal(read(v, BOARD), before[BOARD].replace('[[Research]]', '[[Findings]]'));
  assert.equal(r.links_updated, r.files_updated.reduce((n, f) => n + f.links, 0));
  assert.throws(() => renameNote(v, { path: 'Decisions', new_path: 'Estimates' }), /already exists/);
  assert.throws(() => renameNote(v, { path: 'Decisions', new_path: 'x.png' }), /not a Markdown note/);
  assert.throws(() => renameNote(v, { path: 'Missing', new_path: 'x' }), /No note named/);
  // a note moved to another folder keeps links that still resolve by name
  put(v, 'Rel2.md', '[doc](Estimates.md)\n');
  renameNote(v, { path: 'Rel2', new_path: 'Deep/Er/Rel2.md' });
  assert.equal(read(v, 'Deep/Er/Rel2.md'), '[doc](Estimates.md)\n');
});

test('get_properties and set_property: only the key line changes; comments and order stay', () => {
  const v = vault();
  const fm = '---\ntitle: "Plan: one"\n# a comment\nstatus: open   # trailing\ntags:\n  - a\n  - b\ndone: false\nrelated: [x, "y z"]\n---\n# Body\n';
  put(v, 'P.md', fm);
  assert.deepEqual(getProperties(v, { path: 'P' }).properties, { title: 'Plan: one', status: 'open', tags: ['a', 'b'], done: false, related: ['x', 'y z'] });
  setProperty(v, { path: 'P', key: 'status', value: 'done' });
  assert.equal(read(v, 'P.md'), fm.replace('status: open   # trailing', 'status: done   # trailing'));
  setProperty(v, { path: 'P', key: 'tags', value: ['a', 'c', 'd'] });
  assert.equal(read(v, 'P.md'), fm.replace('status: open   # trailing', 'status: done   # trailing').replace('  - b\n', '  - c\n  - d\n'));
  const now = read(v, 'P.md');
  assert.equal(setProperty(v, { path: 'P', key: 'done', value: false }).changed, false);
  setProperty(v, { path: 'P', key: 'due', value: '2026-12-24' });
  setProperty(v, { path: 'P', key: 'n', value: 3 });
  setProperty(v, { path: 'P', key: 'note', value: 'a: b' });
  assert.equal(read(v, 'P.md'), now.replace('---\n# Body', 'due: 2026-12-24\nn: 3\nnote: "a: b"\n---\n# Body'));
  assert.equal(getProperties(v, { path: 'P' }).properties.note, 'a: b');
  // no front matter yet; a board keeps its kanban key
  const w = read(v, 'Decisions.md');
  const r = setProperty(v, { path: 'Decisions', key: 'status', value: 'final' });
  assert.equal(r.created_front_matter, true);
  assert.equal(read(v, 'Decisions.md'), '---\nstatus: final\n---\n' + w);
  assert.equal(getProperties(v, { path: 'Weather App' }).has_front_matter, false);
  const b = read(v, BOARD);
  setProperty(v, { path: BOARD, key: 'owner', value: 'me' });
  assert.equal(read(v, BOARD), b.replace('kanban-plugin: board\n', 'kanban-plugin: board\nowner: me\n'));
  assert.throws(() => setProperty(v, { path: BOARD, key: 'kanban-plugin', value: 'x' }), /not changed here/);
  assert.throws(() => setProperty(v, { path: 'P', key: 'a:b', value: 1 }), /key must be/);
  assert.throws(() => setProperty(v, { path: 'P', key: 'k', value: { a: 1 } }), /value must be/);
});

test('list_tasks: notes and boards, due from @{date} and from day-list headings, filters', () => {
  const v = vault();
  put(v, 'Plan.md', '# Plan\n\n### 18/12/26\n\n- [ ] Call Anna #work\n- [x] Done thing\n- [ ] Own date @{2026-12-30}\n\n### 19/12/26\n\n- [ ] Later #work/deep\n\n## Other\n\n- [ ] No date\n\n```\n- [ ] in code\n```\n');
  put(v, 'Boards/Week.md', '---\n\nkanban-plugin: board\n\n---\n\n## 21/12/26\n\n- [ ] Day card #work\n- [ ] Card dated @{2026-12-23}\n\n## Backlog\n\n- [ ] Undated\n\n***\n\n## Archive\n\n- [ ] Old\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%\n');
  const all = listTasks(v, {}).tasks;
  const row = (p, t) => all.find(x => x.path === p && x.text.startsWith(t));
  assert.equal(row('Plan.md', 'Call Anna').due, '2026-12-18');
  assert.equal(row('Plan.md', 'Call Anna').line, 5);
  assert.equal(row('Plan.md', 'Own date').due, '2026-12-30');
  assert.equal(row('Plan.md', 'No date').due, undefined);
  assert.equal(row('Boards/Week.md', 'Day card').due, '2026-12-21');
  assert.equal(row('Boards/Week.md', 'Card dated').due, '2026-12-23');
  assert.ok(!all.some(t => /Done thing|in code|Old/.test(t.text)));
  assert.ok(all.some(t => t.path === 'Start Here.md'));
  assert.deepEqual(all.filter(t => t.due).map(t => t.due), [...all.filter(t => t.due).map(t => t.due)].sort());
  assert.equal(all.at(-1).due, undefined);
  assert.deepEqual(listTasks(v, { due_from: '2026-12-19', due_to: '2026-12-23' }).tasks.map(t => t.text.slice(0, 8)), ['Later #w', 'Sketch t', 'Day card', 'Write th', 'Card dat']);
  assert.deepEqual(listTasks(v, { tag: 'work', path: 'Plan.md' }).tasks.map(t => t.text), ['Call Anna #work', 'Later #work/deep']);
  assert.equal(listTasks(v, { path: 'Plan.md', include_done: true }).count, 5);
  assert.equal(listTasks(v, { path: 'Boards' }).tasks.every(t => t.board), true);
  assert.throws(() => listTasks(v, { due_from: '18/12/26' }), /due_from/);
  assert.equal(listTasks(v, { limit: 2 }).tasks.length, 2);
});

test('set_card_date: only the card line changes; day lists follow the date like the tasks view', () => {
  const v = vault();
  const b = read(v, BOARD);
  const r = setCardDate(v, { board: 'Project Board', card: 'Dark mode', date: '2026-12-24' });
  assert.equal(r.changed, true);
  assert.equal(read(v, BOARD), b.replace('- [ ] Dark mode #design', '- [ ] Dark mode #design @{2026-12-24}'));
  setCardDate(v, { board: 'Project Board', card: 'Dark mode', date: null });
  assert.equal(read(v, BOARD), b);
  setCardDate(v, { board: 'Project Board', list: 'Doing', card_index: 0, date: '2026-12-25', time: '09:30' });
  assert.equal(read(v, BOARD), b.replace('#design @{2026-12-20}', '#design @{2026-12-25} @@{09:30}'));
  setCardDate(v, { board: 'Project Board', card: 'Sketch the page', date: '2026-12-26' });
  assert.ok(read(v, BOARD).includes('@{2026-12-26} @@{09:30}'));
  assert.throws(() => setCardDate(v, { board: 'Project Board', card: 'Dark mode', date: 'tomorrow' }), /YYYY-MM-DD/);
  // day lists
  put(v, 'Boards/Days.md', '---\n\nkanban-plugin: board\n\n---\n\n## Week\n\n### 21/12/26\n\n- [ ] Task A\n\n### 22/12/26\n\n\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%\n');
  const d = read(v, 'Boards/Days.md');
  const m = setCardDate(v, { board: 'Boards/Days.md', card: 'Task A', date: '2026-12-22' });
  assert.equal(m.moved_to, 'Week / 22/12/26');
  const after = read(v, 'Boards/Days.md');
  assert.equal(after, d.replace('### 21/12/26\n\n- [ ] Task A\n\n', '### 21/12/26\n\n\n').replace('### 22/12/26\n\n', '### 22/12/26\n\n- [ ] Task A @{2026-12-22}\n'));
  assert.equal(settings(after), settings(d));
  const c = setCardDate(v, { board: 'Boards/Days.md', card: 'Task A', date: null });
  assert.equal(c.moved_to, 'Week');
});

test('add_subtask: one new line under the card, indented like its siblings', () => {
  const v = vault();
  const b = read(v, BOARD);
  const r = addSubtask(v, { board: 'Project Board', card: 'Dark mode', text: 'Pick colors' });
  assert.equal(read(v, BOARD), b.replace('- [ ] Dark mode #design\n', '- [ ] Dark mode #design\n\t- [ ] Pick colors\n'));
  assert.equal(r.index, 0);
  addSubtask(v, { board: 'Project Board', card: 'Dark mode', text: 'Test it' });
  assert.ok(read(v, BOARD).includes('\t- [ ] Pick colors\n\t- [ ] Test it\n'));
  assert.throws(() => addSubtask(v, { board: 'Project Board', card: 'Dark mode', text: ' ' }), /text is required/);
  assert.throws(() => addSubtask(v, { board: 'Project Board', card: 'zzzz', text: 'x' }), /No card/);
});

test('append_to_daily_note: existing note, a new note from the template, a custom folder and format', () => {
  const v = vault();
  const d = read(v, 'Daily/2026-12-17.md');
  put(v, '.obsidian/daily-notes.json', '{"folder":"Daily","format":"YYYY-MM-DD","template":"Templates/Day"}');
  put(v, 'Templates/Day.md', '# {{date:YYYY-MM-DD}}\n\n## Today\n');
  const r = appendToDailyNote(v, { text: '- [ ] call Anna', date: '2026-12-17', heading: 'Today' });
  assert.equal(r.created, false);
  assert.equal(read(v, 'Daily/2026-12-17.md'), d.replace('- [ ] Move the done cards on the [[Boards/Project Board|board]]\n', '- [ ] Move the done cards on the [[Boards/Project Board|board]]\n- [ ] call Anna\n'));
  const n = appendToDailyNote(v, { text: 'Quick thought.', date: '2026-12-18', heading: 'Today' });
  assert.equal(n.created, true);
  assert.equal(read(v, 'Daily/2026-12-18.md'), '# 2026-12-18\n\n## Today\n\nQuick thought.\n');
  put(v, '.obsidian/daily-notes.json', '{"folder":"Journal/2026","format":"DD-MM-YYYY"}');
  appendToDailyNote(v, { text: 'plain', date: '2026-01-05' });
  assert.equal(read(v, 'Journal/2026/05-01-2026.md'), 'plain\n');
  put(v, '.obsidian/daily-notes.json', '{"folder":"../out"}');
  assert.throws(() => appendToDailyNote(v, { text: 'x' }), /point outside the vault/);
  put(v, '.obsidian/daily-notes.json', '{"template":"Nope"}');
  assert.throws(() => appendToDailyNote(v, { text: 'x', date: '2030-01-01' }), /template "Nope.md" was not found/);
  assert.throws(() => appendToDailyNote(v, { text: 'x', date: '1.1.2030' }), /YYYY-MM-DD/);
});

test('errors are ToolErrors an agent can read', () => {
  const v = vault();
  for (const f of [() => createNote(v, {}), () => replaceText(v, { path: 'Research' }), () => setProperty(v, { path: 'Research', key: 'a' })]) assert.throws(f, ToolError);
});

// ---- approval mode ----
import { setTool, commit, proposal, changedRange, approvalsDir, pending, decide, CommitError } from '../src/mcp/commit.mjs';

function approving(v, onPoll, extra = {}) {
  const base = mkdtempSync(join(tmpdir(), 'gemd-appr-'));
  process.env.GEMD_APPROVALS_DIR = base;
  configure({ root: v, approve: true, timeoutMs: 1500, poll: 5, onPoll, ...extra });
  return approvalsDir(v);
}
const done = () => configure({});

test('approval: changedRange and proposal hold only the changed lines, with a short summary', () => {
  const a = 'l1\nl2\nl3\nl4\nl5\nl6\nl7\n', b = 'l1\nl2\nl3\nNEW\nl4\nl5\nl6\nl7\n';
  const r = changedRange(a, b, 1);
  assert.deepEqual(r, { added: 1, removed: 0, start: 3, before: 'l3\nl4', after: 'l3\nNEW\nl4' });
  const p = proposal([{ path: 'N.md', abs: '/x/N.md', before: a, after: b }, { path: 'M.md', abs: '/x/M.md', before: null, after: 'hi\n' }], 'rename_note', 5000, 'id1');
  assert.equal(p.summary, 'rename_note: 2 files');
  assert.deepEqual(p.changes.map(c => c.op), ['edit', 'create']);
  assert.equal(p.changes[1].after, 'hi\n');
  assert.equal(proposal([{ path: 'N.md', abs: '/x', before: 'a', after: 'b' }], 'replace_text', 1, 'i').summary, 'replace_text: +1 -1 lines');
  assert.equal(proposal([{ path: 'N.md', abs: '/x', before: null, after: 'b' }], 'create_note', 1, 'i').summary, 'create_note: create');
});

test('approval: approve applies the same edit; the proposal files are gone afterwards', () => {
  const v = vault(), seen = [];
  const dir = approving(v, (p, d) => { seen.push(p); decide(d, p.id, 'approve'); });
  const before = read(v, 'Research.md');
  setTool('replace_text');
  const r = replaceText(v, { path: 'Research', old_text: 'Data sources', new_text: 'Sources' });
  assert.equal(r.changed, true);
  assert.equal(read(v, 'Research.md'), before.replace('Data sources', 'Sources'));
  assert.equal(seen.length, 1);
  assert.equal(seen[0].summary, 'replace_text: +1 -1 lines');
  assert.equal(seen[0].changes[0].path, 'Research.md');
  assert.deepEqual(pending(dir), []);
  assert.deepEqual(readdirOrEmpty(dir), []);
  done();
});

const readdirOrEmpty = d => { try { return readdirSync(d); } catch { return []; } };
import { readdirSync } from 'node:fs';

test('approval: reject writes nothing and tells the agent; a board tool is held too', () => {
  const v = vault();
  approving(v, (p, d) => decide(d, p.id, 'reject'));
  const b = read(v, BOARD), r = read(v, 'Research.md');
  assert.throws(() => addSubtask(v, { board: 'Project Board', card: 'Dark mode', text: 'x' }), /rejected this edit/);
  assert.throws(() => createNote(v, { path: 'Brand New', content: 'x' }), CommitError);
  assert.throws(() => renameNote(v, { path: 'Research', new_path: 'Moved' }), /rejected/);
  assert.equal(read(v, BOARD), b);
  assert.equal(read(v, 'Research.md'), r);
  assert.ok(!existsSync(join(v, 'Brand New.md')));
  done();
});

test('approval: no answer in time writes nothing; the message says so', () => {
  const v = vault();
  approving(v, null, { timeoutMs: 60 });
  const r = read(v, 'Research.md');
  assert.throws(() => replaceText(v, { path: 'Research', old_text: 'Data sources', new_text: 'Sources' }), /No answer in 1 s, nothing was written/);
  assert.equal(read(v, 'Research.md'), r);
  done();
});

test('approval: a file changed while waiting is not overwritten', () => {
  const v = vault();
  approving(v, (p, d) => { writeFileSync(join(v, 'Research.md'), 'someone else wrote this\n'); decide(d, p.id, 'approve'); });
  assert.throws(() => replaceText(v, { path: 'Research', old_text: 'Data sources', new_text: 'Sources' }), /changed while the edit waited.*retry/);
  assert.equal(read(v, 'Research.md'), 'someone else wrote this\n');
  done();
});

test('approval: a rename is one proposal for all its files and applies together', () => {
  const v = vault(), seen = [];
  approving(v, (p, d) => { seen.push(p); decide(d, p.id, 'approve'); });
  renameNote(v, { path: 'Research', new_path: 'Findings' });
  assert.equal(seen.length, 1);
  assert.ok(seen[0].changes.length >= 3);
  assert.ok(existsSync(join(v, 'Findings.md')) && !existsSync(join(v, 'Research.md')));
  done();
});

test('new files never land outside the vault: dangling symlink, symlinked folder, symlink at the target', () => {
  const v = vault(), out = mkdtempSync(join(tmpdir(), 'gemd-out-'));
  symlinkSync(join(out, 'target.md'), join(v, 'Dangling.md'));
  assert.throws(() => createNote(v, { path: 'Dangling.md', content: 'pwn' }), ToolError);
  assert.throws(() => createNote(v, { path: 'Dangling.md', content: 'pwn', overwrite: true }), ToolError);
  assert.ok(!existsSync(join(out, 'target.md')));
  symlinkSync(out, join(v, 'Folder'));
  assert.throws(() => createNote(v, { path: 'Folder/Deep/x.md', content: 'pwn' }), /outside the vault/);
  symlinkSync(join(v, 'Research.md'), join(v, 'Alias.md'));
  assert.throws(() => createNote(v, { path: 'Alias.md', content: 'x' }), /already exists/);
  symlinkSync(join(out, 'Gone'), join(v, 'DeadDir'));
  assert.throws(() => createNote(v, { path: 'DeadDir/x.md', content: 'pwn' }), /outside the vault|broken symlink/);
  assert.throws(() => renameNote(v, { path: 'Research', new_path: 'Dangling.md' }), ToolError);
  assert.deepEqual(readdirSync(out), []);
  // the commit step itself refuses to follow a symlink or an existing file
  assert.throws(() => commit([{ path: 'L.md', abs: join(v, 'Dangling.md'), root: v, before: null, after: 'pwn' }]), /already exists \(or is a symlink\)/);
  assert.throws(() => commit([{ path: 'Folder/y.md', abs: join(v, 'Folder', 'y.md'), root: v, before: null, after: 'pwn' }]), /outside the vault/);
  assert.deepEqual(readdirSync(out), []);
});
