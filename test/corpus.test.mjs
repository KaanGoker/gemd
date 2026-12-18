// Byte safety on the corpus in test/corpus/: every pure edit touches only the bytes it must,
// and where an inverse edit exists it brings back the original file byte for byte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as K from '../src/kanban.mjs';
import { wrap, link } from '../src/format.mjs';
import { renameLinks, findAnchor, section } from '../src/links.mjs';
import { headings } from '../src/headings.mjs';

const dir = new URL('./corpus/', import.meta.url);
const files = readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'README.md').sort()
  .map(name => ({ name, text: readFileSync(new URL(name, dir), 'utf8') }));
const boards = files.filter(f => K.isKanban(f.text));
const notes = files.filter(f => !K.isKanban(f.text));

test('corpus is LF only and has both notes and boards', () => {
  assert.ok(files.length >= 10 && boards.length >= 5 && notes.length >= 5);
  for (const f of files) assert.ok(!f.text.includes('\r'), `${f.name} has CR bytes; check .gitattributes`);
});

// --- helpers ---

const fmEnd = t => (/^---\n[\s\S]*?\n---(?:\n|$)/.exec(t) || [''])[0].length;
const settingsStart = t => { const i = t.indexOf('\n%% kanban:settings'); return i === -1 ? t.length : i + 1; };
const lineStart = (t, p) => t.lastIndexOf('\n', p - 1) + 1;
const lineEnd = (t, p) => { const i = t.indexOf('\n', p); return i === -1 ? t.length : i; };
const block = (t, c) => { const b = t.slice(c.start, c.end); return b.endsWith('\n') ? b : b + '\n'; };
const cards = t => K.parse(t).flatMap(l => l.cards);

// Changes never overlap, and each lies inside one of the allowed [from, to] ranges.
function confined(changes, allowed, msg) {
  const s = [...changes].sort((a, b) => a.from - b.from);
  for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].to <= s[i].from, `${msg}: changes overlap`);
  for (const c of s) {
    assert.ok(c.from <= c.to, `${msg}: reversed change`);
    assert.ok(allowed.some(([a, b]) => a <= c.from && c.to <= b), `${msg}: change ${c.from}-${c.to} outside ${JSON.stringify(allowed)}`);
  }
}

// Board edits never touch the front matter, and (except the settings edits) never the settings block.
function guarded(t, changes, msg, settingsToo = false) {
  const fm = fmEnd(t), st = settingsToo ? t.length : settingsStart(t);
  confined(changes, [[fm, st]], msg + ' (front matter or settings block touched)');
}

// --- boards ---

for (const { name, text } of boards) {
  const lanes = K.parse(text);
  const all = lanes.flatMap(l => l.cards);
  const atEof = c => c.end === text.length && !text.endsWith('\n');

  test(`${name}: toggle flips one byte, twice is identity`, () => {
    const markers = all.flatMap(c => [c.marker, ...c.subs.map(s => s.marker)]).filter(m => m >= 0);
    assert.ok(markers.length);
    for (const m of markers) {
      const ch = K.toggle(text, m);
      confined(ch, [[m, m + 1]], `marker ${m}`);
      guarded(text, ch, `marker ${m}`);
      const t = K.apply(text, ch);
      assert.equal(t.length, text.length);
      assert.equal(t.slice(0, m) + t.slice(m + 1), text.slice(0, m) + text.slice(m + 1));
      // An upper case [X] comes back as [x], like Obsidian writes it.
      assert.equal(K.apply(t, K.toggle(t, m)), text[m] === 'X' ? text.slice(0, m) + 'x' + text.slice(m + 1) : text);
    }
  });

  test(`${name}: every card moved to every lane and back is lossless`, () => {
    for (const [li, lane] of lanes.entries()) for (const ci of lane.cards.keys()) for (const ti of lanes.keys()) {
      if (ti === li) continue;
      const msg = `lane ${lane.title} card ${ci} to ${lanes[ti].title}`;
      const card = lane.cards[ci];
      const ch = K.moveCard(text, card, lanes[ti], null);
      guarded(text, ch, msg);
      // One exact cut of the card block and one pure insert of the same bytes.
      assert.equal(ch.length, 2, msg);
      const del = ch.find(c => c.insert === ''), ins = ch.find(c => c !== del);
      assert.deepEqual([del.from, del.to], [card.start, card.end], msg);
      assert.equal(ins.from, ins.to, msg);
      assert.equal(ins.insert, block(text, card), msg);
      let t = K.apply(text, ch);
      let l = K.parse(t);
      assert.equal(l.length, lanes.length, msg);
      const moved = l[ti].cards.at(-1);
      assert.equal(block(t, moved), block(text, card), msg);
      t = K.apply(t, K.moveCard(t, moved, l[li], l[li].cards[ci] ?? null));
      // A card that ends the file without a line break comes back with one; nothing else may differ.
      assert.equal(t, atEof(card) ? text + '\n' : text, msg);
    }
  });

  test(`${name}: every card moved before every other card of its lane and back is lossless`, () => {
    for (const [li, lane] of lanes.entries()) for (const ci of lane.cards.keys()) for (const bi of lane.cards.keys()) {
      if (bi === ci || bi === ci + 1) continue;
      const msg = `lane ${lane.title} card ${ci} before ${bi}`;
      const ch = K.moveCard(text, lane.cards[ci], lane, lane.cards[bi]);
      guarded(text, ch, msg);
      let t = K.apply(text, ch);
      let l = K.parse(t);
      assert.deepEqual(l[li].cards.map(c => c.text).sort(), lane.cards.map(c => c.text).sort(), msg);
      const at = bi < ci ? bi : bi - 1;
      t = K.apply(t, K.moveCard(t, l[li].cards[at], l[li], l[li].cards[ci + (bi < ci ? 1 : 0)] ?? null));
      assert.equal(t, atEof(lane.cards[ci]) ? text + '\n' : text, msg);
    }
  });

  test(`${name}: moving into a complete list changes only the checkbox`, () => {
    for (const [li, lane] of lanes.entries()) for (const card of lane.cards) {
      const ti = (li + 1) % lanes.length;
      if (ti === li) continue;
      const t = K.apply(text, K.moveCard(text, card, lanes[ti], null, true));
      const moved = K.parse(t)[ti].cards.at(-1);
      assert.equal(block(t, moved), block(text, card).replace(/^- \[ \]/, '- [x]'));
    }
  });

  test(`${name}: dates and times touch only the card's first line`, () => {
    for (const c of all) {
      const first = [[c.start, c.lineEnd]], msg = `card ${c.text}`;
      for (const ch of [K.setDate(text, c, '2027-03-04'), K.setWhen(text, c, '2027-03-04', '9:30'), K.setWhen(text, c, '')]) {
        confined(ch, first, msg);
        const t = K.apply(text, ch);
        assert.equal(t.slice(t.length - (text.length - c.lineEnd)), text.slice(c.lineEnd), msg);
      }
      // A card without a date: set one, clear it, the line is back, trailing blanks included.
      if (!/@@?\{/.test(c.text)) {
        const t = K.apply(text, K.setDate(text, c, '2027-03-04'));
        const back = K.apply(t, K.setWhen(t, cards(t).find(x => x.start === c.start), ''));
        assert.equal(back, text, msg);
      }
    }
  });

  test(`${name}: edit, duplicate, delete, add and subtask touch only their card`, () => {
    for (const c of all) {
      const msg = `card ${c.text}`;
      // The board sends no edit when the text is unchanged; a saved edit drops trailing blanks of the card.
      const src = K.cardSource(text, c), same = K.editCard(text, c, src);
      confined(same, [[c.start, c.end]], msg);
      if (!/\s$/.test(src)) assert.equal(K.apply(text, same), atEof(c) ? text + '\n' : text, msg);
      const ed = K.editCard(text, c, 'changed text');
      confined(ed, [[c.start, c.end]], msg);
      assert.deepEqual(K.deleteCard(text, c), [{ from: c.start, to: c.end, insert: '' }], msg);
      const dup = K.duplicateCard(text, c);
      assert.deepEqual(dup, [{ from: c.end, to: c.end, insert: (atEof(c) ? '\n' : '') + block(text, c) }], msg);
      const t = K.apply(text, dup), copy = cards(t).find(x => x.start === c.end + (atEof(c) ? 1 : 0)) ?? cards(t).find(x => x.start === c.end);
      assert.equal(K.apply(t, K.deleteCard(t, copy)), atEof(c) ? text + '\n' : text, msg);
      const sub = K.addSub(text, c, 'new sub');
      assert.equal(sub.length, 1);
      assert.equal(sub[0].from, sub[0].to, msg);
      assert.equal(sub[0].from, c.end, msg);
      assert.match(sub[0].insert, /^\n?[ \t]+- \[ \] new sub\n$/, msg);
      const id = K.blockId(text, c);
      if (/\s\^[\w-]+$/.test(c.text)) assert.deepEqual(id.changes, [], msg);
      else assert.deepEqual(id.changes, [{ from: c.lineEnd, to: c.lineEnd, insert: ' ^' + id.id }], msg);
      const ln = K.linkCard(text, c);
      if (ln) confined(ln.changes, [[c.start, c.lineEnd]], msg);
    }
    for (const lane of lanes) for (const top of [false, true]) {
      const ch = K.addCard(text, lane, 'brand new card', top);
      guarded(text, ch, lane.title);
      assert.equal(ch.length, 1);
      assert.equal(ch[0].from, ch[0].to);
      // At the end of a file without a final line break the new card starts on a new line.
      const eof = ch[0].from === text.length && !text.endsWith('\n');
      assert.equal(ch[0].insert, (eof ? '\n' : '') + '- [ ] brand new card\n');
      const t = K.apply(text, ch), added = cards(t).find(x => x.text === 'brand new card');
      assert.equal(K.apply(t, K.deleteCard(t, added)), eof ? text + '\n' : text, `${lane.title} top ${top}`);
    }
  });

  test(`${name}: archiving cards moves exact card blocks and keeps settings`, () => {
    const sets = [...all.map(c => [c]), ...lanes.map((_, i) => K.checkedInTree(lanes, i)).filter(s => s.length)];
    for (const set of sets) {
      if (set.some(c => lanes.find(l => l.cards.includes(c)).archive)) continue;
      const msg = set.map(c => c.text).join(' + ');
      const ch = K.archiveCards(text, set);
      guarded(text, ch, msg);
      for (const c of set) assert.ok(ch.some(x => x.from === c.start && x.to === c.end && x.insert === ''), msg);
      const ins = ch.filter(x => x.insert !== '');
      assert.equal(ins.length, 1, msg);
      assert.equal(ins[0].from, ins[0].to, msg);
      assert.ok(ins[0].insert.includes(set.map(c => block(text, c)).join('')), msg);
      const t = K.apply(text, ch);
      assert.equal(t.slice(settingsStart(t)), text.slice(settingsStart(text)), msg);
      assert.equal(t.slice(0, fmEnd(text)), text.slice(0, fmEnd(text)), msg);
      const arch = K.parse(t).find(l => l.archive);
      assert.deepEqual(arch.cards.slice(-set.length).map(c => c.text), set.map(c => c.text), msg);
    }
  });

  test(`${name}: lanes added, renamed, moved, deleted and archived touch only their lines`, () => {
    const board = lanes.filter(l => !l.archive);
    for (const before of [null, ...board]) {
      const ch = K.addLane(text, 'New lane', before, before ? before.level : 2);
      guarded(text, ch, 'add before ' + before?.title);
      assert.equal(ch[0].from, ch[0].to);
      const t = K.apply(text, ch), nl = K.parse(t).find(l => l.title === 'New lane');
      // Added at the end of a file without a final line break, the lane brings one.
      assert.equal(K.apply(t, K.deleteLane(t, nl)), !before && !text.endsWith('\n') && !text.includes('%% kanban:settings') ? text + '\n' : text, 'add then delete before ' + before?.title);
    }
    for (const lane of lanes) {
      const head = [[lane.start, lane.headEnd]];
      confined(K.renameLane(text, lane, 'Renamed'), head, lane.title);
      const canonical = text.slice(lane.start, lane.headEnd).replace(/\n$/, '') === '#'.repeat(lane.level) + ' ' + lane.title;
      if (canonical) assert.equal(K.apply(text, K.renameLane(text, lane, lane.title)), text, lane.title);
      assert.deepEqual(K.deleteLane(text, lane), [{ from: lane.start, to: lane.treeEnd, insert: '' }]);
    }
    for (const [i, lane] of board.entries()) {
      const n = K.subtreeSize(board, i);
      guarded(text, K.archiveLane(text, lane), 'archive ' + lane.title);
      if (lane.parent || i + n === board.length) continue;
      // To the end and back, with its sublanes.
      let l = K.parse(text).filter(x => !x.archive);
      const ch = K.moveLane(text, l[i], null);
      guarded(text, ch, 'move ' + lane.title);
      let t = K.apply(text, ch);
      l = K.parse(t).filter(x => !x.archive);
      assert.equal(l.at(-n).title, lane.title);
      t = K.apply(t, K.moveLane(t, l.at(-n), l[i]));
      assert.equal(t, text, 'move back ' + lane.title);
    }
  });

  test(`${name}: sort keeps every card block, settings edits stay in the JSON`, () => {
    for (const lane of lanes) for (const by of ['text', 'date']) for (const dir of ['asc', 'desc']) {
      const ch = K.sortLane(text, lane, by, dir);
      if (!ch.length) continue;
      confined(ch, [[lane.cards[0].start, lane.cards.at(-1).end]], lane.title);
      const t = K.apply(text, ch), after = K.parse(t).find(l => l.start === lane.start);
      assert.deepEqual(after.cards.map(c => block(t, c)).sort(), lane.cards.map(c => block(text, c)).sort());
      assert.deepEqual(K.sortLane(t, after, by, dir).length ? K.apply(t, K.sortLane(t, after, by, dir)) : t, t, 'sort is idempotent');
    }
    const m = /%% kanban:settings\s*```\s*([\s\S]*?)\s*```/.exec(text);
    if (!m) {
      // No settings block yet: the edit only appends one at the end.
      const ch = K.setSetting(text, 'x', 1);
      assert.equal(ch[0].from, text.length);
      assert.equal(K.apply(text, ch).slice(0, text.length), text);
      return;
    }
    const json = [m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length];
    const ch = K.setSetting(text, 'gemd-test', true);
    confined(ch, [json], 'setSetting');
    const t = K.apply(text, ch);
    assert.equal(t.slice(0, json[0]), text.slice(0, json[0]));
    if (JSON.stringify(JSON.parse(m[1])) === m[1]) assert.equal(K.apply(t, K.setSetting(t, 'gemd-test', undefined)), text);
    const fold = K.foldSplice(text, 0, 0, 1);
    confined(fold, [json], 'foldSplice');
  });
}

// --- notes ---

// The bytes of `out` outside each renamed name equal those of `orig`: walk both, the new name must stand where an old one stood.
function renamedOnly(orig, out, olds, news) {
  const re = new RegExp(news.map(s => s.replace(/[.*+?^${}()|[\]\\%]/g, '\\$&')).join('|'), 'g');
  let i = 0, j = 0, n = 0, m;
  while ((m = re.exec(out))) {
    const gap = out.slice(j, m.index);
    assert.equal(orig.slice(i, i + gap.length), gap);
    i += gap.length;
    const old = olds.find(o => orig.slice(i, i + o.length).toLowerCase() === o.toLowerCase());
    assert.ok(old, `no old name at ${i}`);
    i += old.length;
    j = m.index + m[0].length;
    n++;
  }
  assert.equal(orig.slice(i), out.slice(j));
  return n;
}

const fenced = text => {
  // Line numbers (0-based) inside fenced code, by fence character and length like CommonMark.
  const out = new Set();
  let fence = null;
  text.split('\n').forEach((l, n) => {
    const f = /^\s*(`{3,}|~{3,})/.exec(l);
    if (fence) { out.add(n); if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !l.trim().slice(f[1].length)) fence = null; }
    else if (f) { fence = f[1]; out.add(n); }
  });
  return out;
};

for (const { name, text } of files) {
  test(`${name}: wrap and unwrap every word touch only the marks`, () => {
    const words = [...text.matchAll(/[\p{L}\p{N}]+/gu)].filter((_, i) => i % 7 === 0).slice(0, 150);
    for (const w of words) for (const mark of ['**', '*', '%%', '==', '~~', '`']) {
      const from = w.index, to = from + w[0].length, msg = `${mark} on ${w[0]} at ${from}`;
      const r = wrap(text, from, to, mark);
      const t = K.apply(text, r.changes);
      assert.equal(t.slice(r.from, r.to), w[0], msg);
      for (const c of r.changes) assert.ok(c.insert === mark || (c.insert === '' && c.to - c.from === mark.length), msg);
      if (r.changes[0].insert === mark) {
        // Wrapped: unwrap gives the original back.
        assert.equal(K.apply(t, wrap(t, r.from, r.to, mark).changes), text, msg);
      }
    }
  });

  test(`${name}: link replaces only the selection`, () => {
    for (const w of [...text.matchAll(/\S+/g)].slice(0, 100)) {
      const from = w.index, to = from + w[0].length, r = link(text, from, to);
      confined(r.changes, [[from, to]], w[0]);
      assert.ok(r.changes[0].insert.includes(w[0]));
    }
  });

  test(`${name}: renameLinks changes only link names`, () => {
    const pairs = [['Renamed Qz', 'Renamed%20Qz']];
    const [out, n] = renameLinks(text, 'Old Note', 'Renamed Qz');
    assert.equal(renamedOnly(text, out, ['Old Note', 'Old%20Note'], pairs[0]), n);
    // Code is not a link: fenced blocks keep their bytes.
    const code = fenced(text), a = text.split('\n'), b = out.split('\n');
    assert.equal(a.length, b.length);
    for (const i of code) assert.equal(b[i], a[i], `${name} line ${i + 1} is code`);
  });

  test(`${name}: headings and anchors skip front matter and code`, () => {
    const lines = text.split('\n'), code = fenced(text), fm = text.slice(0, fmEnd(text)).split('\n').length - 1;
    for (const h of headings(text)) {
      assert.ok(!code.has(h.line - 1), `heading in code at ${h.line}`);
      assert.ok(h.line > fm, `heading in front matter at ${h.line}`);
      assert.match(lines[h.line - 1], /^ {0,3}#{1,6}\s/);
      if (K.isKanban(text)) continue;
      const at = findAnchor(text, h.text);
      assert.ok(at >= 0 && !code.has(at), `anchor ${h.text}`);
      assert.ok(section(text, h.text).startsWith(lines[at].trim()));
    }
    for (const i of code) {
      const m = /^ {0,3}#{1,6}\s+(.+)$/.exec(lines[i]);
      if (m && !headings(text).some(h => h.text === m[1].trim())) assert.equal(findAnchor(text, m[1]), -1, `${name} code line ${i + 1} found as anchor`);
    }
  });
}
