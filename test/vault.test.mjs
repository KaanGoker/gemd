import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inVault, VaultIndex, resolve, linkPath, makeLink, relink, linkTargets, newNoteFolders, noteFromLink } from '../src/core/vault.mjs';
import { formatDate, fillTemplate, dailyNote } from '../src/core/dates.mjs';

const ix = new VaultIndex([
  'Weather App.md', 'Projects/Weather App.md', 'Projects/Plan.md', 'Archive/Old/Plan.md', 'Plan.md',
  'Projects/sub/Idea.md', 'Notes/Idea.md', 'img/photo.png', 'docs/Spec.pdf', 'Daily/2026-12-17.md',
  'Notes/v1.2 Release.md', 'Only Here.md', '.obsidian/app.json', '.trash/Gone.md',
]);

test('resolve: case-insensitive names, .md optional, unique name wins at once', () => {
  assert.equal(resolve(ix, 'only here', 'Notes/x.md'), 'Only Here.md');
  assert.equal(resolve(ix, 'ONLY HERE.md', ''), 'Only Here.md');
  assert.equal(resolve(ix, 'photo.png', 'Notes/x.md'), 'img/photo.png');
  assert.equal(resolve(ix, 'Spec.pdf#page=2', ''), 'docs/Spec.pdf');
  assert.equal(resolve(ix, 'v1.2 release', ''), 'Notes/v1.2 Release.md');
  assert.equal(resolve(ix, 'Missing', ''), null);
  assert.equal(resolve(ix, 'Gone', ''), null); // dot folders are not part of the vault
});

test('resolve: headings, blocks and aliases do not change the file', () => {
  assert.equal(resolve(ix, 'Only Here#Some Heading', ''), 'Only Here.md');
  assert.equal(resolve(ix, 'Only Here#^block-1', ''), 'Only Here.md');
  assert.equal(resolve(ix, 'Only Here|shown text', ''), 'Only Here.md');
  assert.equal(resolve(ix, '#Heading', 'Plan.md'), 'Plan.md');
  assert.equal(resolve(ix, '', 'Projects/Plan.md'), 'Projects/Plan.md');
});

test('resolve: shared names pick the vault path, then the source folder, then the shortest path', () => {
  assert.equal(resolve(ix, 'Plan', 'Archive/Old/x.md'), 'Plan.md'); // an exact vault path wins
  assert.equal(resolve(ix, 'Weather App', 'Projects/x.md'), 'Weather App.md');
  assert.equal(resolve(ix, 'Idea', 'Projects/x.md'), 'Projects/sub/Idea.md'); // under the source folder
  assert.equal(resolve(ix, 'Idea', 'Notes/x.md'), 'Notes/Idea.md');
  assert.equal(resolve(ix, 'Idea', 'Other/x.md'), 'Notes/Idea.md'); // shortest path
  assert.equal(resolve(ix, 'projects/plan', 'Notes/x.md'), 'Projects/Plan.md');
  assert.equal(resolve(ix, 'Old/Plan', ''), 'Archive/Old/Plan.md'); // path suffix
});

test('resolve: relative and absolute paths', () => {
  assert.equal(resolve(ix, '../Notes/Idea', 'Projects/sub/x.md'), null);
  assert.equal(resolve(ix, '../../Notes/Idea', 'Projects/sub/x.md'), 'Notes/Idea.md');
  assert.equal(resolve(ix, './Idea', 'Notes/x.md'), 'Notes/Idea.md');
  assert.equal(resolve(ix, './sub/Idea', 'Projects/x.md'), 'Projects/sub/Idea.md');
  assert.equal(resolve(ix, '/Plan', 'Projects/x.md'), 'Plan.md');
  assert.equal(resolve(ix, '/Projects/Plan.md', ''), 'Projects/Plan.md');
  assert.equal(resolve(ix, '/Old/Plan', ''), null); // a leading slash means the full path
});

test('VaultIndex follows creates, deletes and folder deletes', () => {
  const v = new VaultIndex(['a/One.md', 'a/b/Two.md', 'Three.md']);
  v.add('c/Two.md');
  assert.equal(resolve(v, 'Two', 'c/x.md'), 'c/Two.md');
  v.remove('a');
  assert.deepEqual(v.paths().sort(), ['Three.md', 'c/Two.md']);
  v.remove('c/two.md');
  assert.equal(resolve(v, 'Two', ''), null);
  assert.equal(v.get('three.MD'), 'Three.md');
});

test('linkPath: shortest, relative and absolute like Obsidian', () => {
  assert.equal(linkPath(ix, 'Only Here.md', 'Notes/x.md'), 'Only Here');
  assert.equal(linkPath(ix, 'Projects/Plan.md', 'Notes/x.md'), 'Projects/Plan'); // shared name: full path
  assert.equal(linkPath(ix, 'Plan.md', 'Notes/x.md'), 'Plan'); // the exact path wins, so the name is enough
  assert.equal(linkPath(ix, 'img/photo.png', 'Notes/x.md'), 'photo.png');
  assert.equal(linkPath(ix, 'Projects/sub/Idea.md', 'Notes/x.md', 'absolute'), 'Projects/sub/Idea');
  assert.equal(linkPath(ix, 'Projects/sub/Idea.md', 'Notes/x.md', 'relative'), '../Projects/sub/Idea');
  assert.equal(linkPath(ix, 'Projects/sub/Idea.md', 'Projects/x.md', 'relative'), 'sub/Idea');
  assert.equal(linkPath(ix, 'Only Here.md', 'Projects/sub/x.md', 'relative'), '../../Only Here');
  assert.equal(linkPath(ix, 'Only Here.md', 'x.md', 'relative', false), 'Only Here.md');
});

test('makeLink: wikilinks or Markdown links, embeds, headings, aliases', () => {
  assert.equal(makeLink(ix, 'Only Here.md', 'x.md'), '[[Only Here]]');
  assert.equal(makeLink(ix, 'Only Here.md', 'x.md', { sub: '#Top', alias: 'here' }), '[[Only Here#Top|here]]');
  assert.equal(makeLink(ix, 'Only Here.md', 'x.md', { alias: 'only here' }), '[[only here]]');
  assert.equal(makeLink(ix, 'img/photo.png', 'x.md', { embed: true }), '![[photo.png]]');
  assert.equal(makeLink(ix, 'Only Here.md', 'x.md', { markdown: true }), '[Only Here](Only%20Here.md)');
  assert.equal(makeLink(ix, 'img/photo.png', 'x.md', { markdown: true, embed: true, format: 'absolute' }), '![](img/photo.png)');
  assert.equal(makeLink(ix, 'Plan.md', 'Plan.md', { sub: '#Goal' }), '[[#Goal]]');
});

test('linkTargets finds wikilinks, embeds and local Markdown links with their paths', () => {
  const t = 'a [[One|x]] ![[two.png|200]] [[#Local]] [m](Three%20Four.md#h) [w](https://x.y) ![](img/p.png) `[[code]]`';
  assert.deepEqual(linkTargets(t).map(l => l.path), ['One', 'two.png', '', 'Three Four.md', 'img/p.png', 'code']);
});

test('relink: a renamed note gets every link that pointed to it, in its own style', () => {
  const before = new VaultIndex(['Old Note.md', 'Notes/x.md', 'Other/Old Note.md', 'img/a.png']);
  const after = new VaultIndex(['New One.md', 'Notes/x.md', 'Other/Old Note.md', 'img/a.png']);
  const moved = new Map([['Old Note.md', 'New One.md']]);
  const t = 'a [[Old Note]] b [[old note|alias]] c ![[Old Note#H]] d [[Other/Old Note]] e [x](../Old%20Note.md) f [y](/Old%20Note.md#h) g [[Old Notes]]';
  const [out, n] = relink(t, 'Notes/x.md', 'Notes/x.md', before, after, moved);
  assert.equal(out, 'a [[New One]] b [[New One|alias]] c ![[New One#H]] d [[Other/Old Note]] e [x](../New%20One.md) f [y](New%20One.md#h) g [[Old Notes]]');
  assert.equal(n, 5);
});

test('relink: links inside fenced code stay as they are', () => {
  const before = new VaultIndex(['Old Note.md', 'x.md']), after = new VaultIndex(['New One.md', 'x.md']);
  const moved = new Map([['Old Note.md', 'New One.md']]);
  const t = '[[Old Note]]\n```\n[[Old Note]]\n````\n```\n[x](Old%20Note.md)\n````\n~~~\n[[Old Note]]\n~~~\nafter [[Old Note]]';
  const [out, n] = relink(t, 'x.md', 'x.md', before, after, moved);
  assert.equal(out, '[[New One]]\n```\n[[Old Note]]\n````\n```\n[x](Old%20Note.md)\n````\n~~~\n[[Old Note]]\n~~~\nafter [[New One]]');
  assert.equal(n, 2);
});

test('relink: a move keeps links that still find the file, fixes path links, honors the format', () => {
  const before = new VaultIndex(['a/Note.md', 'x.md', 'b/Thing.md', 'c/Thing.md']);
  const after = new VaultIndex(['z/Note.md', 'x.md', 'b/Thing.md', 'd/Thing.md']);
  const moved = new Map([['a/Note.md', 'z/Note.md'], ['c/Thing.md', 'd/Thing.md']]);
  const t = '[[Note]] [[a/Note]] [[c/Thing]] [[b/Thing]]';
  assert.deepEqual(relink(t, 'x.md', 'x.md', before, after, moved).slice(0, 2), ['[[Note]] [[Note]] [[d/Thing]] [[b/Thing]]', 2]);
  assert.deepEqual(relink('[[a/Note.md]]', 'x.md', 'x.md', before, after, moved, { format: 'relative' }), ['[[z/Note.md]]', 1, [{ from: 2, to: 11, insert: 'z/Note.md' }]]);
  // the moved note itself: its relative links are rewritten from the new place
  const own = relink('[[../x]] [[./Note]]', 'a/Note.md', 'z/Note.md', before, after, moved, { format: 'relative' });
  assert.deepEqual(own, ['[[../x]] [[./Note]]', 0, []]);
  const deep = new VaultIndex(['a/Note.md', 'x.md']), deeper = new VaultIndex(['a/b/Note.md', 'x.md']);
  assert.deepEqual(relink('[[../x]]', 'a/Note.md', 'a/b/Note.md', deep, deeper, new Map([['a/Note.md', 'a/b/Note.md']]), { format: 'relative' }).slice(0, 2), ['[[../../x]]', 1]);
});

test('new notes go where app.json says', () => {
  assert.deepEqual(newNoteFolders({}, 'a/b/x.md'), ['']);
  assert.deepEqual(newNoteFolders({ newFileLocation: 'current' }, 'a/b/x.md'), ['a/b', '']);
  assert.deepEqual(newNoteFolders({ newFileLocation: 'folder', newFileFolderPath: '/Inbox/' }, 'a/x.md'), ['Inbox', '']);
  assert.equal(noteFromLink('New Idea', 'Inbox'), 'Inbox/New Idea.md');
  assert.equal(noteFromLink('Ideas/New', 'Inbox'), 'Ideas/New.md'); // a path in the link counts from the vault root
  assert.equal(noteFromLink('Note.md', ''), 'Note.md');
  assert.equal(noteFromLink('./Sub/New', 'Inbox', 'a/b/x.md'), 'a/b/Sub/New.md');
  assert.equal(noteFromLink('../New', 'Inbox', 'a/b/x.md'), 'a/New.md');
});

const d = new Date(2026, 0, 3, 9, 5, 7, 42); // Saturday 3 January 2026, 09:05:07.042

test('formatDate covers the common moment tokens', () => {
  assert.equal(formatDate(d, 'YYYY-MM-DD'), '2026-01-03');
  assert.equal(formatDate(d, 'YY M D'), '26 1 3');
  assert.equal(formatDate(d, 'dddd, MMMM Do YYYY'), 'Saturday, January 3rd 2026');
  assert.equal(formatDate(d, 'ddd DD MMM'), 'Sat 03 Jan');
  assert.equal(formatDate(d, 'dd d E e'), 'Sa 6 6 6');
  assert.equal(formatDate(d, 'HH:mm:ss.SSS'), '09:05:07.042');
  assert.equal(formatDate(new Date(2026, 0, 3, 15, 0), 'h:mm A, hh a, k'), '3:00 PM, 03 pm, 15');
  assert.equal(formatDate(d, 'Q DDD DDDD'), '1 3 003');
  assert.equal(formatDate(d, '[Week] W, GGGG-[W]WW'), 'Week 1, 2026-W01');
  assert.equal(formatDate(new Date(2027, 0, 1), 'GGGG-[W]WW gggg-ww'), '2026-W53 2027-01');
  assert.equal(formatDate(new Date(2026, 11, 31), 'GGGG-[W]WW gggg-ww'), '2026-W53 2027-01');
  assert.equal(formatDate(d, 'YYYY/MMMM/YYYY-MMM-DD'), '2026/January/2026-Jan-03');
  assert.equal(formatDate(d, '[Today is] dddd'), 'Today is Saturday');
  assert.equal(formatDate(new Date(2026, 0, 11), 'Do Mo'), '11th 1st');
  assert.equal(formatDate(new Date(2026, 0, 22), 'Do'), '22nd');
});

test('fillTemplate replaces title, date and time like the core Templates plugin', () => {
  const t = '# {{title}}\n{{date}} {{time}}\n{{DATE:dddd}} {{time:HH}} {{Title}}';
  assert.equal(fillTemplate(t, { title: 'My Note' }, {}, d), '# My Note\n2026-01-03 09:05\nSaturday 09 My Note');
  assert.equal(fillTemplate('{{date}} {{time}}', {}, { dateFormat: 'DD.MM.YYYY', timeFormat: 'h A' }, d), '03.01.2026 9 AM');
});

test('dailyNote gives the folders to try, the title and the template file', () => {
  assert.deepEqual(dailyNote({}, {}, d), { folders: [''], name: '2026-01-03', template: '' });
  assert.deepEqual(dailyNote({ folder: 'Daily/', format: 'YYYY/MM/DD ddd', template: 'Templates/Day' }, {}, d),
    { folders: ['Daily'], name: '2026/01/03 Sat', template: 'Templates/Day.md' });
  assert.deepEqual(dailyNote({}, { newFileLocation: 'folder', newFileFolderPath: 'Inbox' }, d).folders, ['Inbox', '']);
});

test('inVault keeps every path inside the vault: dots resolved, nothing above the root, no drives', () => {
  assert.equal(inVault('a/./b/../c'), 'a/c');
  assert.equal(inVault('/Inbox/'), 'Inbox'); // Obsidian settings count a leading slash from the vault root
  assert.equal(inVault('a\\b'), 'a/b');
  assert.equal(inVault(''), '');
  assert.equal(inVault('..'), null);
  assert.equal(inVault('a/../../etc/passwd'), null);
  assert.equal(inVault('..\\..\\x'), null);
  assert.equal(inVault('C:/Windows'), null);
  assert.equal(inVault('c:x'), null);
  assert.equal(inVault('//server/share'), null);
  assert.equal(inVault('a/\0b'), null);
});

test('settings and links that point out of the vault are refused', () => {
  assert.deepEqual(newNoteFolders({ newFileLocation: 'folder', newFileFolderPath: '../../tmp' }, 'x.md'), ['']);
  assert.deepEqual(newNoteFolders({ newFileLocation: 'folder', newFileFolderPath: 'A/../B' }, 'x.md'), ['B', '']);
  assert.equal(noteFromLink('../../../evil', '', 'a/x.md'), null);
  assert.equal(noteFromLink('../x', '', 'x.md'), null);
  assert.equal(noteFromLink('a/../../evil', 'Inbox', 'x.md'), null);
  assert.equal(noteFromLink('Sub/./New', 'Inbox', 'x.md'), 'Sub/New.md');
  assert.equal(dailyNote({ folder: '../out' }, {}, d), null);
  assert.equal(dailyNote({ format: '[../../]YYYY' }, {}, d), null);
  assert.equal(dailyNote({ format: '[/]YYYY' }, {}, d), null);
  assert.equal(dailyNote({ template: '../../secret' }, {}, d), null);
  assert.equal(dailyNote({ folder: 'C:/x' }, {}, d), null);
});

test('relink: links inside inline code stay as they are', () => {
  const before = new VaultIndex(['Old Note.md', 'x.md']), after = new VaultIndex(['New One.md', 'x.md']);
  const moved = new Map([['Old Note.md', 'New One.md']]);
  const t = 'a `[[Old Note]]` b [[Old Note]] c ``[x](Old%20Note.md)`` d `x\n[[Old Note]]` e';
  assert.deepEqual(relink(t, 'x.md', 'x.md', before, after, moved).slice(0, 2), ['a `[[Old Note]]` b [[New One]] c ``[x](Old%20Note.md)`` d `x\n[[Old Note]]` e', 1]);
});
