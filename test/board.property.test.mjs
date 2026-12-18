// Property tests: random boards, random sequences of card and lane moves.
// Every card keeps its bytes, the front matter and settings block stay identical, no card is lost or doubled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as K from '../src/core/kanban.mjs';

const RUNS = Number(process.env.GEMD_RUNS) || 300;

// Card text: Markdown-ish noise, unicode, tags, dates, links; never a line break.
const chunk = fc.constantFrom('a', 'b', 'Z', ' ', '  ', '\t', '#tag', '#x/y', '@{2026-12-04}', '@@{9:30}', '[[Note|alias]]', '[x]', '- [ ]', '## ', '`code`', '%%c%%', '^id-1', 'ığüş', 'مرحبا', '👩‍💻', '**b**', '|', '$x$', '```');
const line = fc.array(chunk, { maxLength: 6 }).map(a => a.join(''));
const card = fc.record({
  box: fc.constantFrom('- [ ] ', '- [x] ', '- [X] ', '- '),
  text: line,
  subs: fc.array(fc.record({ indent: fc.constantFrom('\t', '    ', '  ', '\t\t'), box: fc.constantFrom('- [ ] ', '- [x] ', '- ', ''), text: line }), { maxLength: 3 }),
  gap: fc.constantFrom('', '', '', '\n'),
});
const lane = fc.record({ title: line, top: fc.constantFrom('\n', '\n\n', '\n\n\n'), cards: fc.array(card, { maxLength: 5 }), tail: fc.constantFrom('', '\n', '\n\n') });
const board = fc.record({
  front: fc.constantFrom('---\n\nkanban-plugin: board\n\n---\n\n', '---\nkanban-plugin: board\ntags: [a, b]\n---\n\n'),
  lanes: fc.array(lane, { minLength: 1, maxLength: 5 }),
  archive: fc.option(fc.array(card, { maxLength: 3 }), { nil: null }),
  settings: fc.constantFrom(null, '{"kanban-plugin":"board"}', '{"kanban-plugin":"board","list-collapse":[false,true],"complete-lists":["L1"]}'),
  finalNewline: fc.boolean(),
}).map(render);

// Each card starts with a unique id `cN` so it can be found after any move.
function render(b) {
  let n = 0, s = b.front;
  const cards = cs => cs.map(c => `${c.box}c${n++} ${c.text}`.trimEnd() + '\n' + c.subs.map(x => `${x.indent}${x.box}s ${x.text}\n`).join('') + c.gap).join('');
  b.lanes.forEach((l, i) => { s += `## L${i} ${l.title}`.trimEnd() + l.top + cards(l.cards) + l.tail + '\n'; });
  if (b.archive) s += '***\n\n## Archive\n\n' + cards(b.archive) + '\n';
  if (b.settings) s += `%% kanban:settings\n\`\`\`\n${b.settings}\n\`\`\`\n%%`;
  return b.finalNewline ? s : s.replace(/\n+$/, '');
}

const settingsStart = t => { const i = t.indexOf('\n%% kanban:settings'); return i === -1 ? t.length : i + 1; };
const frontEnd = t => /^---\n[\s\S]*?\n---\n/.exec(t)[0].length;
const block = (t, c) => { const b = t.slice(c.start, c.end); return b.endsWith('\n') ? b : b + '\n'; };
const byId = t => {
  const m = new Map();
  for (const l of K.parse(t)) for (const c of l.cards) {
    const id = /^c\d+(?= |$)/.exec(c.text)?.[0];
    assert.ok(id, `card without id: ${JSON.stringify(c.text)}`);
    assert.ok(!m.has(id), `card ${id} duplicated`);
    m.set(id, block(t, c));
  }
  return m;
};
const titles = t => K.parse(t).map(l => l.title);

// One step: indexes are taken modulo what the board has at that moment.
const step = fc.record({ card: fc.nat(), lane: fc.nat(), before: fc.option(fc.nat(), { nil: null }) });

function invariants(orig, t) {
  assert.deepEqual(byId(t), byId(orig));
  assert.equal(t.slice(0, frontEnd(orig)), orig.slice(0, frontEnd(orig)));
  if (orig.includes('%% kanban:settings')) assert.equal(t.slice(settingsStart(t)), orig.slice(settingsStart(orig)));
}

test('random card moves keep every card byte for byte, settings and front matter identical', async () => {
  await fc.assert(fc.property(board, fc.array(step, { maxLength: 25 }), (orig, steps) => {
    const lanes0 = titles(orig);
    let t = orig;
    for (const s of steps) {
      const lanes = K.parse(t), cards = lanes.flatMap(l => l.cards);
      if (!cards.length) break;
      const c = cards[s.card % cards.length], to = lanes[s.lane % lanes.length];
      const before = s.before === null || !to.cards.length ? null : to.cards[s.before % to.cards.length];
      const ch = K.moveCard(t, c, to, before);
      if (ch.length) {
        // Exactly one cut of the card block and one insert of the same bytes.
        const del = ch.find(x => x.insert === '');
        assert.deepEqual([del.from, del.to], [c.start, c.end]);
        assert.equal(ch.find(x => x !== del).insert.replace(/^\n/, ''), block(t, c));
      }
      t = K.apply(t, ch);
      invariants(orig, t);
      assert.deepEqual(titles(t), lanes0);
    }
  }), { numRuns: RUNS });
});

test('moves into a complete list change only the checkbox', async () => {
  await fc.assert(fc.property(board, fc.array(step, { maxLength: 10 }), (orig, steps) => {
    const want = byId(orig);
    let t = orig;
    for (const s of steps) {
      const lanes = K.parse(t), cards = lanes.flatMap(l => l.cards);
      if (!cards.length) break;
      const c = cards[s.card % cards.length], to = lanes[s.lane % lanes.length];
      t = K.apply(t, K.moveCard(t, c, to, null, true));
    }
    for (const [id, b] of byId(t)) assert.ok(b === want.get(id) || b === want.get(id).replace(/^- \[ \]/, '- [x]'), id);
  }), { numRuns: RUNS });
});

test('random lane moves keep every card and the settings block', async () => {
  await fc.assert(fc.property(board, fc.array(fc.record({ lane: fc.nat(), before: fc.option(fc.nat(), { nil: null }) }), { maxLength: 15 }), (orig, steps) => {
    const set = titles(orig).sort();
    let t = orig;
    for (const s of steps) {
      const lanes = K.parse(t).filter(l => !l.archive);
      const l = lanes[s.lane % lanes.length], before = s.before === null ? null : lanes[s.before % lanes.length];
      t = K.apply(t, K.moveLane(t, l, before));
      invariants(orig, t);
      assert.deepEqual(titles(t).sort(), set);
    }
  }), { numRuns: RUNS });
});

test('a card moved away and back returns the board to its bytes', async () => {
  await fc.assert(fc.property(board, fc.nat(), fc.nat(), (orig, ci, li) => {
    const lanes = K.parse(orig), all = lanes.flatMap(l => l.cards);
    if (!all.length) return;
    const c = all[ci % all.length], from = lanes.findIndex(l => l.cards.includes(c)), i = lanes[from].cards.indexOf(c);
    const to = li % lanes.length;
    if (to === from) return;
    let t = K.apply(orig, K.moveCard(orig, c, lanes[to], null));
    const l = K.parse(t);
    t = K.apply(t, K.moveCard(t, l[to].cards.at(-1), l[from], l[from].cards[i] ?? null));
    // A file without a final line break may gain one (an insert at its end starts on a new line).
    const want = !orig.endsWith('\n') && t.endsWith('\n') ? orig + '\n' : orig;
    // A blank line above the card (other than the one under the lane heading) cannot be told on the way back
    // from one below the card above, nor a blank line below the first card of a lane without one under its heading
    // from that heading blank: there only blank lines may shift. Every other blank line stays on its side.
    const head = lanes[from].headEnd, above = i ? lanes[from].cards[i - 1].end : head + (orig[head] === '\n' ? 1 : 0);
    const blankAbove = c.start > above && /^\n+$/.test(orig.slice(above, c.start));
    const headless = i === 0 && orig[head] !== '\n' && orig[c.end] === '\n';
    if (blankAbove || headless) assert.equal(t.replace(/\n+/g, '\n'), want.replace(/\n+/g, '\n'));
    else assert.equal(t, want);
  }), { numRuns: RUNS });
});
