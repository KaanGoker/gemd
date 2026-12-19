// Text made to be slow: every pure function that runs on untrusted notes must stay near linear on it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpuMs } from './cpu.mjs';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as V from '../src/core/vault.mjs';
import * as L from '../src/core/links.mjs';
import * as N from '../src/core/navigate.mjs';
import * as K from '../src/core/kanban.mjs';
import * as F from '../src/core/frontmatter.mjs';
import { headings } from '../src/core/headings.mjs';
import { searchEntries } from '../src/core/search.mjs';
import { fillTemplate, formatDate } from '../src/core/dates.mjs';
import { makeNote } from '../src/core/bases/note.mjs';
import { findHidden, wrapHidden } from '../src/core/hidden.mjs';
import { backlinks, searchNotes } from '../src/mcp/notes.mjs';
import { listTasks } from '../src/mcp/taskEdits.mjs';

const SIZE = 120000,
  LIMIT_MS = 1500; // the old patterns took 3 s to minutes at this size, the linear ones a few ms
const rep = s => s.repeat(Math.ceil(SIZE / s.length)).slice(0, SIZE);
const zw = String.fromCharCode(0x200b);
const hostile = {
  brackets: rep('['), wiki: rep('[[a'), alias: rep('[[a|'), aliasBrackets: '[[a|' + rep('[ '), bangs: rep('!['), urls: rep('[a]('), labels: rep('[a'), afterLabel: rep(']('),
  links: rep('[[a]] '), mdLinks: rep('[a](b.md) '), mixed: rep('[[a]] [a](b.md) abc '),
  heading: '# a' + rep(' ') + 'b', headingHashes: '# a' + rep(' #') + 'b', task: '- [ ] a' + rep(' ') + 'b', spaces: rep(' ') + 'x',
  dates: rep('@{'), times: rep('@@{'), tags: rep(' #1'), tagged: '- [ ] ' + rep('#a ') + 'x', template: rep('{{date:'), word: rep('abc/'), noSpace: rep('a') + ' ',
  key: '---\na' + rep(' ') + 'b\n---\n', value: '---\na: x' + rep(' ') + 'y\n---\n', comment: '---\na: ' + rep(' #') + '\n---\n', openQuote: '---\na: "' + rep('\\"') + '\n---\n',
  settings: '%% kanban:settings\n```' + rep(' ') + 'x', settingsMany: rep('%% kanban:settings '), hidden: rep(zw + 'a'), hiddenTags: rep('<' + zw),
  ticks: rep('` '), fences: rep('```\n'), lines: rep('a\n'), cards: rep('- [ ] a @{2026-01-01} #t\n'), heads: rep('# a\n'),
};
const board = t => '---\n\nkanban-plugin: board\n\n---\n\n## L\n\n' + t + '\n';
const ix = new V.VaultIndex(['a.md', 'b.md', 'n.md']),
  after = new V.VaultIndex(['c.md', 'b.md', 'n.md']);
const functions = {
  linkTargets: t => V.linkTargets(t),
  linkSpans: t => t.split('\n').forEach(l => N.linkSpans(l)),
  relink: t => V.relink(t, 'n.md', 'n.md', ix, after, new Map([['a.md', 'c.md']])),
  shownLinks: t => { [...t.matchAll(L.WIKI_LINK)]; [...t.matchAll(L.MD_LINK)]; },
  headings, section: t => { L.section(t, 'zz'); L.section(t, '^zz'); },
  searchEntries: t => { searchEntries('n.md', t); searchEntries('n.md', board(t)); },
  makeNote: t => makeNote({ path: 'n.md', text: t }),
  settings: t => { K.settings(t); K.settings(board(t)); K.setSetting(t, 'a', 1); K.isKanban(t); },
  cardParts: t => t.split('\n').forEach(l => { K.tagsOf(l); K.dateOf(l); K.timeOf(l); K.withoutDate(l); }),
  cardEdits: t => { const b = board('- [ ] ' + t.split('\n')[0]), c = K.parse(b)[0].cards[0]; K.linkCard(b, c); K.setWhen(b, c, '2026-01-01'); K.setDate(b, c, '2026-01-01'); },
  properties: t => F.readProperties(t),
  mentions: t => N.mentions(t + ' abc', 'abc'),
  hidden: t => { findHidden(t); wrapHidden(t, () => 'x'); },
  template: t => { fillTemplate(t, { title: 'x' }); formatDate(new Date(), t); },
};
for (const [name, f] of Object.entries(functions))
  test(`hostile text: ${name} stays fast`, () => {
    for (const [kind, t] of Object.entries(hostile)) {
      const ms = cpuMs(() => f(t), LIMIT_MS);
      assert.ok(ms < LIMIT_MS, `${name} on ${kind}: ${Math.round(ms)} ms`);
    }
  });

test('hostile text: the MCP read tools stay fast', () => {
  for (const [kind, t] of Object.entries(hostile)) {
    const v = mkdtempSync(join(tmpdir(), 'gemd-slow-'));
    writeFileSync(join(v, 'n.md'), t);
    writeFileSync(join(v, 'a.md'), '# a\n');
    writeFileSync(join(v, 'board.md'), board(t));
    const ms = cpuMs(() => { backlinks(v, { path: 'a' }); searchNotes(v, { query: 'zzz' }); listTasks(v, {}); }, LIMIT_MS * 2);
    assert.ok(ms < LIMIT_MS * 2, `${kind}: ${Math.round(ms)} ms`);
  }
});

test('the linear patterns read the same links, headings and properties as before', () => {
  const paths = s => V.linkTargets(s).map(l => l.path);
  assert.deepEqual(paths('[[a]] ![[b|c]] [x](d%20e.md) ![i](<f g.png>) [u](https://x.y) [[h#i|j]]'), ['a', 'b', 'd e.md', 'f g.png', 'h']);
  assert.deepEqual(paths('[ ] task [x](a.md)'), ['a.md']);
  assert.deepEqual([...'[[a|b [c]] [[d]] ![[e#f|9]]'.matchAll(L.WIKI_LINK)].map(m => m.slice(1, 4)), [['', 'a', 'b [c'], ['', 'd', undefined], ['!', 'e#f', '9']]);
  assert.deepEqual([...'[a](b) [c](d e) [x]y](z)'.matchAll(L.MD_LINK)].map(m => m.slice(1, 3)), [['a', 'b']]);
  assert.deepEqual(headings('# a #\n##  b ##  \n# c#\n#\n# d # e\n## ##\n').map(h => h.text), ['a', 'b', 'c#', 'd # e', '##']);
  assert.equal(L.section('# C#\nx\n# D ##\ny\n', 'D'), '# D ##\ny');
  assert.deepEqual(F.readProperties('---\na  : b  # c\nd: "x # y" # z\ne: #f\n---\n'), { a: 'b', d: 'x # y', e: '#f' });
  assert.equal(K.withoutDate('a  @{2026-01-01} @@{10:00} b'), 'a b');
});

test('settings with wrong types never break a board, and editing one key keeps the others as written', () => {
  const b = s => board('- [ ] a') + `\n%% kanban:settings\n\`\`\`\n${s}\n\`\`\`\n%%\n`;
  assert.deepEqual(K.settings(b('null')), {});
  assert.deepEqual(K.settings(b('[1]')), {});
  assert.deepEqual(K.settings(b('{"complete-lists":5,"tag-colors":{"a":1},"list-collapse":"x","lane-width":300}')), { 'lane-width': 300 });
  assert.deepEqual(K.settings(b('{"complete-lists":["a",1],"tag-colors":[null,{"tagKey":"#a"}]}')), { 'complete-lists': ['a'], 'tag-colors': [{ tagKey: '#a' }] });
  const t = b('{"complete-lists":5}');
  assert.match(K.apply(t, K.setSetting(t, 'x', 1)), /\{"complete-lists":5,"x":1\}/);
});

test('card text is always one line, whatever the line break', () => {
  for (const br of ['\n', '\r', '\r\n', '\u2028', '\u2029'])
    assert.equal(K.insertCard(0, `a${br}%% kanban:settings`)[0].insert, '- [ ] a %% kanban:settings\n');
});
