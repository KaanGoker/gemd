import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VaultIndex, makeLink } from '../src/core/vault.mjs';
import { linkSpans, snippet, mentions, linkItEdit } from '../src/core/navigate.mjs';
import { searchEntries, rank } from '../src/core/search.mjs';
import { buildGraph, localGraph, withoutOrphans } from '../src/core/graph.mjs';

test('linkSpans: whole span of wikilinks, embeds and Markdown links', () => {
  const l = 'See [[Plan|the plan]] and ![[img.png]] and [x](Other.md) and [web](https://a.b).';
  const s = linkSpans(l);
  assert.deepEqual(s.map(x => l.slice(x.from, x.to)), ['[[Plan|the plan]]', '![[img.png]]', '[x](Other.md)']);
  assert.equal(s[0].path, 'Plan');
});

test('snippet: short line whole, list marker stripped, highlight kept', () => {
  const l = '- [ ] Call about [[Plan]] today';
  const r = snippet(l, l.indexOf('[['), l.indexOf(']]') + 2);
  assert.equal(r.text, 'Call about [[Plan]] today');
  assert.equal(r.text.slice(r.hl[0], r.hl[1]), '[[Plan]]');
});

test('snippet: a long line gives the sentence with the link', () => {
  const a = 'First sentence is here and it goes on for a long while without anything. ';
  const b = 'The second one mentions [[Plan]] and stays short. ';
  const c = 'Third sentence closes the paragraph with some more filler words to make it long enough. '.repeat(3);
  const l = a + b + c;
  const at = l.indexOf('[[Plan]]');
  const r = snippet(l, at, at + 8, 80);
  assert.equal(r.text, 'The second one mentions [[Plan]] and stays short.');
  assert.equal(r.text.slice(r.hl[0], r.hl[1]), '[[Plan]]');
});

test('snippet: a long sentence is cut around the link with ellipses', () => {
  const l = 'word '.repeat(60) + '[[Plan]]' + ' word'.repeat(60);
  const at = l.indexOf('[[');
  const r = snippet(l, at, at + 8, 100);
  assert.ok(r.text.length <= 104);
  assert.ok(r.text.startsWith('\u2026') && r.text.endsWith('\u2026'));
  assert.equal(r.text.slice(r.hl[0], r.hl[1]), '[[Plan]]');
});

test('mentions: plain title only, not in links, code, URLs, tags or front matter', () => {
  const t = [
    '---', 'title: Weather App', '---',
    'I built the Weather App last week.',
    'See [[Weather App]] and [Weather App](Weather%20App.md).',
    'Run `Weather App` in code.',
    'https://x.dev/Weather App/ nope',
    '#Weather App tag',
    'weather app in lower case counts, but Weather Application does not.',
    '```', 'Weather App in fence', '```',
  ].join('\n');
  const m = mentions(t, 'Weather App');
  assert.deepEqual(m.map(x => [x.line, x.from, x.to]), [[3, 12, 23], [8, 0, 11]]);
});

test('mentions: titles under 3 characters and word fragments do not count', () => {
  assert.deepEqual(mentions('a to b\nin it', 'to'), []);
  assert.deepEqual(mentions('Plans and replan and Plan.', 'Plan').map(x => x.from), [21]);
});

test('linkItEdit: a minimal range edit, alias when the case differs', () => {
  const ix = new VaultIndex(['Projects/Weather App.md', 'Notes/Today.md']);
  const line = 'I built the Weather App last week.';
  const e = linkItEdit(ix, line, { from: 12, to: 23 }, 'Projects/Weather App.md', 'Notes/Today.md');
  assert.deepEqual(e, { from: 12, to: 23, insert: '[[Weather App]]' });
  const low = linkItEdit(ix, 'the weather app', { from: 4, to: 15 }, 'Projects/Weather App.md', 'Notes/Today.md');
  assert.equal(low.insert, '[[weather app]]');
  const md = linkItEdit(ix, line, { from: 12, to: 23 }, 'Projects/Weather App.md', 'Notes/Today.md', { markdown: true });
  assert.equal(md.insert, '[Weather App](Weather%20App.md)');
  assert.equal(makeLink(ix, 'Projects/Weather App.md', 'Notes/Today.md', { alias: 'Weather App' }), '[[Weather App]]');
});

const TEXT = ['# Title', '', 'Intro', '## Setup steps', 'x', '```', '# not a heading', '```'].join('\n');
test('searchEntries: note, headings with lines, no fenced headings', () => {
  const e = searchEntries('Notes/My Plan.md', TEXT);
  assert.deepEqual(e.map(x => [x.kind, x.title, x.line]), [['note', 'My Plan', 0], ['heading', 'Title', 0], ['heading', 'Setup steps', 3]]);
});

test('searchEntries: a Kanban board gives its cards with their lines', () => {
  const board = ['---', 'kanban-plugin: board', '---', '', '## Todo', '', '- [ ] Buy milk @{2026-12-20} #home', '- [x] Call Sam', '', '## Done', '', '%% kanban:settings', '```', '{"kanban-plugin":"board"}', '```', '%%'].join('\n');
  const e = searchEntries('Boards/Tasks.md', board);
  const cards = e.filter(x => x.kind === 'card');
  assert.deepEqual(cards.map(x => [x.title, x.line, x.lane]), [['Buy milk #home', 6, 'Todo'], ['Call Sam', 7, 'Todo']]);
  assert.ok(e.some(x => x.kind === 'heading' && x.title === 'Todo'));
});

test('rank: prefix and word starts beat scattered letters; fuzzy subsequence matches', () => {
  const e = ['Weather App', 'Whale Encounter Art Plan', 'Meeting notes', 'Zebra'].map(t => ({ kind: 'note', title: t, path: t + '.md', line: 0 }));
  assert.equal(rank(e, 'weather')[0].title, 'Weather App');
  assert.equal(rank(e, 'weathr')[0].title, 'Weather App');
  assert.ok(rank(e, 'wap').map(x => x.title).includes('Weather App'));
  assert.deepEqual(rank(e, 'mtgnts').map(x => x.title), ['Meeting notes']);
  assert.deepEqual(rank(e, 'qqq'), []);
  assert.equal(rank(e, '').length, 4);
});

test('rank: a short query (1 to 4 letters) matches only at word starts or as one piece; longer ones stay fuzzy', () => {
  const e = ["What's inside", 'Windows setup', 'Weather App', 'Meeting notes', 'Rewind'].map(t => ({ kind: 'note', title: t, path: 'n/' + t + '.md', line: 0 }));
  const titles = q => rank(e, q).map(x => x.title);
  assert.deepEqual(titles('wind'), ['Windows setup', 'Rewind']);
  assert.equal(titles('win')[0], 'Windows setup');
  assert.ok(titles('wap').includes('Weather App'));
  assert.ok(titles('mn').includes('Meeting notes'));
  assert.ok(titles('ins').includes("What's inside"));
  assert.ok(titles('eath').includes('Weather App'));
  assert.deepEqual(titles('wthr'), []);
  assert.deepEqual(titles('mtgn'), []);
  assert.ok(titles('weathr').includes('Weather App'));
  assert.ok(titles('wtsinsde').includes("What's inside"));
});

test('rank: a 10,000 character repetitive line finishes fast for short and long queries', () => {
  const e = [{ kind: 'card', title: 'a '.repeat(5000), path: 'b.md', line: 0 }, { kind: 'note', title: 'a'.repeat(10000), path: 'c.md', line: 0 }];
  for (const q of ['aaaaaaaaab', 'aaab', 'aab', 'ab']) {
    const t = performance.now();
    rank(e, q);
    assert.ok(performance.now() - t < 50, q + ' took ' + (performance.now() - t));
  }
});

test('rank: several words all have to match, any order; notes before headings on a tie', () => {
  const e = [
    { kind: 'heading', title: 'Plan', path: 'a.md', line: 3 },
    { kind: 'note', title: 'Plan', path: 'b.md', line: 0 },
    { kind: 'card', title: 'Buy milk for the plan', path: 'c.md', line: 1 },
  ];
  assert.equal(rank(e, 'plan')[0].kind, 'note');
  assert.deepEqual(rank(e, 'milk plan').map(x => x.kind), ['card']);
});

test('rank: limit and speed on 100k entries', () => {
  const e = [];
  for (let i = 0; i < 100000; i++) e.push({ kind: i % 3 ? 'heading' : 'note', title: 'Note number ' + i + ' about topic ' + (i % 97), path: 'f/' + i + '.md', line: 0 });
  const t = Date.now();
  const r = rank(e, 'topic 42', 50);
  assert.equal(r.length, 50);
  assert.ok(Date.now() - t < 800, 'took ' + (Date.now() - t));
});

const FILES = [
  { path: 'A.md', links: ['B', 'C', 'A', 'B'] }, { path: 'B.md', links: ['C'] }, { path: 'C.md', links: [] },
  { path: 'D.md', links: ['C', 'Missing'] }, { path: 'E.md', links: [] }, { path: 'F.md', links: ['E'] },
];
const ix2 = () => new VaultIndex(FILES.map(f => f.path));

test('buildGraph: resolved links only, no self loops, no duplicates, degree counts', () => {
  const g = buildGraph(FILES, ix2());
  assert.equal(g.nodes.length, 6);
  assert.deepEqual(g.edges.map(e => [g.nodes[e[0]].id, g.nodes[e[1]].id]).sort(), [['A.md', 'B.md'], ['A.md', 'C.md'], ['B.md', 'C.md'], ['D.md', 'C.md'], ['F.md', 'E.md']].sort());
  const deg = Object.fromEntries(g.nodes.map(n => [n.id, n.degree]));
  assert.deepEqual(deg, { 'A.md': 2, 'B.md': 2, 'C.md': 3, 'D.md': 1, 'E.md': 1, 'F.md': 1 });
  assert.equal(g.nodes[0].title, 'A');
});

test('buildGraph: orphans have degree 0 and can be dropped', () => {
  const g = buildGraph([...FILES, { path: 'Lone.md', links: [] }], new VaultIndex([...FILES.map(f => f.path), 'Lone.md']));
  assert.equal(g.nodes.find(n => n.id === 'Lone.md').degree, 0);
  const h = withoutOrphans(g);
  assert.equal(h.nodes.length, 6);
  assert.ok(h.edges.every(e => h.nodes[e[0]] && h.nodes[e[1]]));
});

test('localGraph: neighbors up to depth, both directions', () => {
  const g = buildGraph(FILES, ix2());
  const ids = (d, from) => localGraph(g, from, d).nodes.map(n => n.id).sort();
  assert.deepEqual(ids(1, 'B.md'), ['A.md', 'B.md', 'C.md']);
  assert.deepEqual(ids(2, 'B.md'), ['A.md', 'B.md', 'C.md', 'D.md']);
  assert.deepEqual(ids(2, 'E.md'), ['E.md', 'F.md']);
  assert.deepEqual(ids(2, 'Nope.md'), []);
  const l = localGraph(g, 'B.md', 1);
  assert.ok(l.edges.every(e => l.nodes[e[0]] && l.nodes[e[1]]));
});

test('localGraph: only the links between the notes shown are counted, not the vault total', () => {
  const g = buildGraph(FILES, ix2());
  assert.equal(g.edges.length, 5);
  const l = localGraph(g, 'E.md', 2);
  assert.deepEqual([l.nodes.length, l.edges.length], [2, 1]);
  const d = localGraph(g, 'D.md', 1);
  assert.deepEqual([d.nodes.length, d.edges.length], [2, 1]);
  assert.deepEqual([withoutOrphans(l).nodes.length, withoutOrphans(l).edges.length], [2, 1]);
});
