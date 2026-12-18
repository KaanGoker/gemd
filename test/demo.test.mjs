import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillDates, hiddenNote, agentEdit, shouldShowNews, DEMO_MARK } from '../src/core/demo.mjs';
import { findHidden } from '../src/core/hidden.mjs';
import { parse, dayOf, isKanban } from '../src/core/kanban.mjs';

const now = new Date(2026, 11, 30, 9, 0);

test('fillDates writes today plus N days in any moment format, across years', () => {
  assert.equal(fillDates('### {{date+0:DD/MM/YY}}', now), '### 30/12/26');
  assert.equal(fillDates('### {{date+1:DD/MM/YY}}', now), '### 31/12/26');
  assert.equal(fillDates('@{{{date+3:YYYY-MM-DD}}}', now), '@{2027-01-02}');
  assert.equal(fillDates('{{date-1:D MMM}}', now), '29 Dec');
  assert.equal(fillDates('no tokens {{title}}', now), 'no tokens {{title}}');
});

test('the demo board fills into a tasks board with day lists for today and tomorrow', async () => {
  const { readFileSync } = await import('node:fs');
  const t = fillDates(readFileSync(new URL('../media/demo-vault/Boards/Tasks.md', import.meta.url), 'utf8'), now);
  assert.ok(isKanban(t));
  assert.doesNotMatch(t, /\{\{date/);
  const days = parse(t).map(l => dayOf(l.title)).filter(Boolean);
  assert.deepEqual(days.slice(0, 2), ['2026-12-30', '2026-12-31']);
  assert.match(t, /"kanban-plugin":"tasks"/);
});

test('hiddenNote has hidden spots the scanner finds, one of them tag text that decodes', () => {
  const t = hiddenNote(), f = findHidden(t);
  assert.ok(f.length >= 3);
  assert.ok(f.some(x => x.text && /Decisions/.test(x.text)));
});

test('agentEdit appends a line to the note and puts a card on top of the first list', () => {
  const note = '# Weather App\n\nBody\n';
  const board = '---\n\nkanban-plugin: board\n\n---\n\n## Week\n\n- [ ] one\n';
  const r = agentEdit(note, board);
  assert.ok(r.note.startsWith(note));
  assert.match(r.note.slice(note.length), /Agent/);
  assert.equal(parse(r.board)[0].cards[0].text.startsWith('Agent'), true);
  assert.equal(parse(r.board)[0].cards[1].text, 'one');
  assert.equal(agentEdit('no newline', board).note.startsWith('no newline\n\n- Agent'), true);
  assert.match(r.note, /Body\n\n- Agent/);
  assert.match(agentEdit('a\n\n', board).note, /^a\n\n- Agent/);
});

test('the news shows once per minor version, only from 1.1 on', () => {
  assert.equal(shouldShowNews('1.1.2', undefined), true);
  assert.equal(shouldShowNews('1.1.2', '1.1'), false);
  assert.equal(shouldShowNews('1.1.3', '1.1'), false);
  assert.equal(shouldShowNews('1.0.9', undefined), false);
  assert.equal(shouldShowNews('1.2.0', '1.1'), true);
  assert.equal(DEMO_MARK, '.gemd-demo');
});
