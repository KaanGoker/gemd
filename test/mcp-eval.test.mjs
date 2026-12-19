// Gaps an evaluation with real agents found in the server: comments lost in a list, subtasks that could not be ticked,
// tasks that a date filter missed, and Markdown links that stopped being paths after a move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setProperty } from '../src/mcp/properties.mjs';
import { setCardDone } from '../src/mcp/boards.mjs';
import { listTasks } from '../src/mcp/taskEdits.mjs';
import { renameNote } from '../src/mcp/noteEdits.mjs';

const vault = files => {
  const root = mkdtempSync(join(tmpdir(), 'gemd-eval-'));
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), text);
  }
  return { root, read: p => readFileSync(join(root, p), 'utf8') };
};

test('a list property keeps the lines, quotes and comments of the items that stay', () => {
  const note = '---\ntitle: Trip\npacking:\n  - tent # the blue one\n  # for the rain\n  - "jacket"\n  - stove\nend: 1\n---\nbody\n';
  const list = (value, want) => {
    const { root, read } = vault({ 'A.md': note });
    setProperty(root, { path: 'A', key: 'packing', value });
    assert.equal(read('A.md'), want, JSON.stringify(value));
  };
  const has = (from, to) => note.replace(from, to);
  list(['tent', 'jacket', 'stove', 'rope'], has('  - stove\n', '  - stove\n  - rope\n'));
  list(['map', 'tent', 'jacket', 'stove'], has('  - tent', '  - map\n  - tent'));
  list(['tent', 'stove'], has('  - "jacket"\n', '')); // a comment on its own line is never thrown away
  list(['tent', 'jacket'], has('  - stove\n', ''));
  list(['tent', 'coat', 'stove'], has('  - "jacket"', '  - coat'));
  list(['jacket', 'tent', 'stove'], has('  - tent # the blue one\n  # for the rain\n  - "jacket"', '  # for the rain\n  - "jacket"\n  - tent # the blue one'));
  list(['tent', 'jacket', 'stove'], note);
});

test('a one-line list stays on its line, with its comment', () => {
  const { root, read } = vault({ 'A.md': '---\ntags: [a, "b c"] # both\nx: 1\n---\n' });
  setProperty(root, { path: 'A', key: 'tags', value: ['a', 'b c', 'd'] });
  assert.equal(read('A.md'), '---\ntags: [a, "b c", d] # both\nx: 1\n---\n');
});

test('set_card_done ticks one subtask and nothing else, and says where a subtask sits', () => {
  const board = '---\n\nkanban-plugin: board\n\n---\n\n## Doing\n\n- [ ] Paint the hall\n\t- [ ] buy rollers\n\t- [x] pick a color\n- [ ] Call Ann\n';
  const { root, read } = vault({ 'B.md': board });
  const r = setCardDone(root, { board: 'B', card: 'Paint', subtask: 'rollers', done: true });
  assert.deepEqual([r.card, r.subtask, r.done], ['Paint the hall', 'buy rollers', true]);
  assert.equal(read('B.md'), board.replace('- [ ] buy rollers', '- [x] buy rollers'));
  setCardDone(root, { board: 'B', card: 'Paint', subtask: 'rollers', done: true });
  assert.equal(read('B.md'), board.replace('- [ ] buy rollers', '- [x] buy rollers'), 'ticking twice changes nothing');
  assert.throws(() => setCardDone(root, { board: 'B', card: 'buy rollers', done: true }), /is a subtask of the card "Paint the hall"/);
  assert.throws(() => setCardDone(root, { board: 'B', card: 'Paint', subtask: 'sand', done: true }), /buy rollers; pick a color/);
});

test('list_tasks finds cards nested under a day list and the usual ways to write a due date', () => {
  const { root } = vault({
    'B.md': '---\n\nkanban-plugin: board\n\n---\n\n## 17/12/26\n\n- [ ] direct\n\n### Evening\n\n- [ ] nested\n\n## Later\n\n- [ ] someday\n',
    'N.md': '- [ ] plugin 📅 2026-12-18\n- [ ] dataview [due:: 2026-12-19]\n- [ ] words (due 2026-12-20)\n- [ ] residue 2026-12-18\n- [ ] gemd @{2026-12-21}\n',
  });
  const r = listTasks(root, { due_from: '2026-12-17', due_to: '2026-12-20' });
  assert.deepEqual(r.tasks.map(t => [t.text.split(' ')[0], t.due]), [
    ['direct', '2026-12-17'],
    ['nested', '2026-12-17'],
    ['plugin', '2026-12-18'],
    ['dataview', '2026-12-19'],
    ['words', '2026-12-20'],
  ]);
  assert.equal(r.undated_left_out, 2);
  assert.equal(listTasks(root, {}).undated_left_out, undefined);
});

test('a Markdown link that is a path stays a path when its target moves; a wikilink follows the vault setting', () => {
  const { root, read } = vault({
    '.obsidian/app.json': '{"newLinkFormat":"shortest"}',
    'Work/Parts.md': '# Parts\n',
    'Notes/Log.md': 'See [parts](../Work/Parts.md#Top) and [[Work/Parts]].\n',
  });
  renameNote(root, { path: 'Work/Parts.md', new_path: 'Old Stock/Parts.md' });
  assert.match(read('Notes/Log.md'), /\[parts\]\(\.\.\/Old%20Stock\/Parts\.md#Top\)/);
  assert.match(read('Notes/Log.md'), /\[\[Parts\]\]/);
});
