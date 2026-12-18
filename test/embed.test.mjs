import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse, apply, toggle, addCard, moveCard, isKanban } from '../src/core/kanban.mjs';
import { toEdits, boardTarget, embedLanes } from '../src/core/embed.mjs';

const board = '---\n\nkanban-plugin: board\n\n---\n\n## To do\n\n- [ ] one\n- [ ] two\n\n## Doing\n\n- [ ] three\n\n***\n\n## Archive\n\n- [x] old\n\n%% kanban:settings\n```\n{"kanban-plugin":"board","complete-lists":["Done"]}\n```\n%%';

test('toEdits turns offset changes into the line and character edits the host applies', () => {
  const c = parse(board)[0].cards[0];
  const [e] = toEdits(board, toggle(board, c.marker));
  assert.deepEqual(e, { from: { line: 8, ch: 3 }, to: { line: 8, ch: 4 }, insert: 'x' });
});

test('toEdits on an insert at the end of the file and on a multi-line move', () => {
  const l = parse(board);
  const edits = toEdits(board, moveCard(board, l[0].cards[0], l[1], null));
  assert.equal(edits.length, 2);
  // Applying them the way VS Code does (all ranges refer to the old text) gives the same text as apply.
  const lines = board.split('\n');
  const off = ({ line, ch }) => lines.slice(0, line).reduce((n, s) => n + s.length + 1, 0) + ch;
  let t = board;
  for (const e of [...edits].sort((a, b) => off(b.from) - off(a.from))) t = t.slice(0, off(e.from)) + e.insert + t.slice(off(e.to));
  assert.equal(t, apply(board, moveCard(board, l[0].cards[0], l[1], null)));
});

test('embedLanes: board lanes only, archive left out', () => {
  assert.deepEqual(embedLanes(board).map(l => l.title), ['To do', 'Doing']);
});

test('boardTarget: a board embed is a link without a section; .md is optional', () => {
  assert.equal(boardTarget('Some Board'), 'Some Board');
  assert.equal(boardTarget('Some Board.md'), 'Some Board.md');
  assert.equal(boardTarget('Some Board#Doing'), null);
  assert.equal(boardTarget('folder/Some Board|alias'), 'folder/Some Board');
  assert.equal(boardTarget('pic.png'), null);
});

test('a board text is told from a note', () => {
  assert.ok(isKanban(board));
  assert.ok(!isKanban('# A\n- [ ] x\n'));
});

test('addCard in the embed goes where the board says (end, or top with prepend)', () => {
  const lane = parse(board)[0];
  assert.equal(apply(board, addCard(board, lane, 'new')).split('\n')[10], '- [ ] new');
  assert.equal(apply(board, addCard(board, lane, 'new', true)).split('\n')[8], '- [ ] new');
});
