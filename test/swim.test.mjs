import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { parse, apply, moveCard } from '../src/core/kanban.mjs';
import { firstTag, swimGrid, retag, swimDrop } from '../src/core/swim.mjs';

const board = '---\n\nkanban-plugin: board\n\n---\n\n## Backlog\n\n- [ ] Add a city #feature\n- [ ] Dark mode #design #ui\n- [ ] Write the README @{2026-12-22}\n\n\n## Doing\n\n- [ ] Sketch the page #design @{2026-12-20}\n- [ ] Cache calls, see [[Estimates#Part]] ^abc123\n- plain #feature note\n\n## Done\n\n- [x] Compare data #Feature\n\n%% kanban:settings\n```\n{"kanban-plugin":"board"}\n```\n%%';
const lanes = () => parse(board);

test('firstTag is the first tag of the first line, or empty', () => {
  const l = lanes();
  assert.equal(firstTag(l[0].cards[0]), '#feature');
  assert.equal(firstTag(l[0].cards[1]), '#design');
  assert.equal(firstTag(l[0].cards[2]), '');
  assert.equal(firstTag(l[1].cards[1]), '');
});

test('swimGrid: one row per first tag, A to Z, No tag last; a card sits in its first tag row only', () => {
  const g = swimGrid(lanes());
  assert.deepEqual(g.map(r => r.label), ['#design', '#feature', 'No tag']);
  assert.deepEqual(g.map(r => r.key), ['#design', '#feature', '']);
  const text = r => r.cells.map(c => c.map(x => x.text));
  assert.deepEqual(text(g[0]), [['Dark mode #design #ui'], ['Sketch the page #design @{2026-12-20}'], []]);
  // #Feature (other case) joins the #feature row.
  assert.deepEqual(text(g[1]), [['Add a city #feature'], ['plain #feature note'], ['Compare data #Feature']]);
  assert.deepEqual(text(g[2]), [['Write the README @{2026-12-22}'], ['Cache calls, see [[Estimates#Part]] ^abc123'], []]);
});

test('swimGrid keeps an empty No tag row, and every card shows once', () => {
  const t = '---\n\nkanban-plugin: board\n\n---\n\n## A\n\n- [ ] x #t\n\n## B\n\n';
  const g = swimGrid(parse(t));
  assert.deepEqual(g.map(r => r.key), ['#t', '']);
  assert.equal(g.flatMap(r => r.cells.flat()).length, 1);
  assert.deepEqual(swimGrid([]).map(r => r.key), ['']);
});

const retagged = (li, ci, tag) => { const c = lanes()[li].cards[ci]; return apply(board, retag(board, c, tag)); };

test('retag replaces the first tag only, in place', () => {
  const t = retagged(0, 1, '#feature');
  assert.equal(t, board.replace('Dark mode #design #ui', 'Dark mode #feature #ui'));
  assert.equal(retagged(0, 1, 'feature'), t, 'the # is optional');
});

test('retag to the same tag is no change', () => {
  assert.deepEqual(retag(board, lanes()[0].cards[0], '#feature'), []);
  assert.deepEqual(retag(board, lanes()[0].cards[2], ''), []);
});

test('retag adds a tag at the end of the first line when there is none', () => {
  assert.equal(retagged(0, 2, '#design'), board.replace('Write the README @{2026-12-22}', 'Write the README @{2026-12-22} #design'));
});

test('retag adds a tag before the block id', () => {
  assert.equal(retagged(1, 1, '#design'), board.replace('see [[Estimates#Part]] ^abc123', 'see [[Estimates#Part]] #design ^abc123'));
});

test('retag works on a hand-written card without a checkbox, and on a checked card', () => {
  assert.equal(retagged(1, 2, '#design'), board.replace('plain #feature note', 'plain #design note'));
  assert.equal(retagged(2, 0, '#design'), board.replace('Compare data #Feature', 'Compare data #design'));
});

test('retag to nothing removes the first tag and one blank', () => {
  assert.equal(retagged(0, 1, ''), board.replace('Dark mode #design #ui', 'Dark mode #ui'));
  assert.equal(retagged(0, 0, ''), board.replace('Add a city #feature', 'Add a city'));
  const t = '- [ ] #solo rest\n';
  assert.equal(apply(t, retag(t, { start: 0, lineEnd: 16 }, '')), '- [ ] rest\n');
});

test('retag touches only the card line, and the subtasks stay', () => {
  const t = '## A\n\n- [ ] one #a\n\t- [ ] sub #b\n- [ ] two\n';
  const c = parse(t)[0].cards[0];
  assert.equal(apply(t, retag(t, c, '#z')), '## A\n\n- [ ] one #z\n\t- [ ] sub #b\n- [ ] two\n');
});

test('retag does not read a link anchor as a tag', () => {
  const t = '## A\n\n- [ ] see [[Note#Head]] done\n';
  assert.equal(apply(t, retag(t, parse(t)[0].cards[0], '#x')), '## A\n\n- [ ] see [[Note#Head]] done #x\n');
});

test('swimDrop: same lane, other row retags only; other lane moves; same cell does nothing', () => {
  const l = lanes(), card = l[0].cards[1];
  assert.deepEqual(swimDrop(card, l[0], l[0], '#feature', null), { tag: '#feature', move: false });
  assert.deepEqual(swimDrop(card, l[0], l[0], '#design', null), { tag: undefined, move: false });
  assert.deepEqual(swimDrop(card, l[0], l[1], '#design', null), { tag: undefined, move: true });
  assert.deepEqual(swimDrop(card, l[0], l[1], '#feature', null), { tag: '#feature', move: true });
  assert.deepEqual(swimDrop(card, l[0], l[0], '', null), { tag: '', move: false });
  // Dropped before a card of the same lane: a move, plus the new tag.
  assert.deepEqual(swimDrop(card, l[0], l[0], '#feature', l[0].cards[0]), { tag: '#feature', move: true });
  assert.deepEqual(swimDrop(card, l[0], l[0], '#design', l[0].cards[2]), { tag: undefined, move: true });
});

test('a drop across rows and lists: retag then move gives both changes', () => {
  const l = lanes(), card = l[0].cards[1];
  let t = apply(board, retag(board, card, '#feature'));
  const c2 = parse(t)[0].cards[1];
  t = apply(t, moveCard(t, c2, parse(t)[2], null));
  const done = parse(t)[2].cards.map(c => c.text);
  assert.deepEqual(done, ['Compare data #Feature', 'Dark mode #feature #ui']);
});

const REAL = process.env.GEMD_BOARD;
test('real board: every card retagged and untagged keeps all other bytes', { skip: !REAL || !existsSync(REAL) }, () => {
  const real = readFileSync(REAL, 'utf8');
  for (const lane of parse(real)) for (const card of lane.cards) {
    const added = apply(real, retag(real, card, '#zz'));
    const back = apply(added, retag(added, parse(added).flatMap(l => l.cards).find(c => c.start === card.start), ''));
    if (!/#/.test(card.text.replace(/\[\[[^\]]*\]\]/g, ''))) assert.equal(back, real);
    // Everything outside the card's first line is untouched.
    assert.equal(added.slice(0, card.start), real.slice(0, card.start));
    assert.equal(added.slice(added.length - (real.length - card.lineEnd)), real.slice(card.lineEnd));
  }
});
