import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBase } from '../src/core/bases/parse.mjs';
import { runBase } from '../src/core/bases/run.mjs';
import { makeNote } from '../src/core/bases/note.mjs';
import { label, canon, editableKey } from '../src/core/bases/props.mjs';
import { imageOf } from '../src/core/bases/cells.mjs';

const NOW = new Date(2026, 11, 18, 12).getTime();
const book = (n, rating, extra = '') =>
  makeNote({
    path: `Books/${n}.md`,
    text: `---\nrating: ${rating}\nauthor: "[[A ${n}]]"\ncover: "[[${n}.jpg]]"\n${extra}---\n#book\n`,
    mtime: NOW,
  });
const notes = [
  book('Dune', 5),
  book('Emma', 3, 'status: read\n'),
  book('Ulysses', 4, 'status: reading\n'),
  makeNote({ path: 'Notes/Idea.md', text: 'Just an idea\n', mtime: NOW }),
];
const parse = t => {
  const r = parseBase(t);
  assert.ok(r.base, r.error);
  return r.base;
};
const names = r => r.groups.flatMap(g => g.rows.map(x => x.title));

test('parse: the documented keys, defaults, errors', () => {
  const b = parse(`filters:
  and:
    - file.hasTag("book")
formulas:
  double: rating * 2
properties:
  formula.double:
    displayName: Twice
views:
  - type: table
    name: All
    order: [file.name, rating]
    sort:
      - property: rating
        direction: DESC
    limit: 2
    groupBy:
      property: status
      direction: ASC
  - type: cards
    name: Gallery
    image: note.cover
    cardSize: 220
`);
  assert.equal(b.views.length, 2);
  assert.deepEqual(b.views[0].sort, [{ property: 'rating', direction: 'DESC' }]);
  assert.equal(b.views[0].limit, 2);
  assert.deepEqual(b.views[0].groupBy, { property: 'status', direction: 'ASC' });
  assert.equal(b.views[1].image, 'note.cover');
  assert.equal(b.formulas.double, 'rating * 2');
  assert.equal(parse('').views[0].type, 'table', 'an empty base is one table of every note');
  assert.ok(parseBase('views: [unclosed').error);
  assert.ok(parseBase('- a\n- b').error);
  assert.equal(parseBase('filters: file.hasTag("a")\nviews:\n  - type: table\n').base.filters, 'file.hasTag("a")');
});

test('run: global and view filters combine, and/or/not', () => {
  const t = f => names(runBase(parse(f), notes, { now: NOW }));
  assert.deepEqual(t('filters:\n  and:\n    - file.hasTag("book")\n    - rating >= 4\n'), ['Dune', 'Ulysses']);
  assert.deepEqual(t('filters:\n  or:\n    - rating == 3\n    - file.inFolder("Notes")\n'), ['Emma', 'Idea']);
  assert.deepEqual(t('filters:\n  not:\n    - file.inFolder("Books")\n'), ['Idea']);
  assert.deepEqual(t('filters: file.name == "Dune.md"\n'), ['Dune']);
  assert.deepEqual(
    t('filters: file.hasTag("book")\nviews:\n  - type: table\n    filters: rating < 5\n'),
    ['Emma', 'Ulysses'],
  );
});

test('run: sort, limit, groups, view-only sort override', () => {
  const b = parse('filters: file.hasTag("book")\nviews:\n  - type: table\n    sort:\n      - property: rating\n        direction: DESC\n    limit: 2\n');
  assert.deepEqual(names(runBase(b, notes, { now: NOW })), ['Dune', 'Ulysses']);
  assert.equal(runBase(b, notes, { now: NOW }).total, 3);
  assert.deepEqual(names(runBase(b, notes, { now: NOW, sort: { id: 'note.rating', dir: 'ASC' } })), ['Emma', 'Ulysses']);
  const g = runBase(parse('filters: file.hasTag("book")\nviews:\n  - type: table\n    groupBy:\n      property: status\n      direction: ASC\n'), notes, { now: NOW });
  assert.deepEqual(g.groups.map(x => x.label), ['read', 'reading', 'No value']);
  assert.deepEqual(g.groups.at(-1).rows.map(r => r.title), ['Dune']);
  const d = runBase(parse('views:\n  - type: table\n    groupBy:\n      property: status\n      direction: DESC\n'), notes, { now: NOW });
  assert.deepEqual(d.groups.map(x => x.label), ['reading', 'read', 'No value']);
});

test('run: empty values sort last either way', () => {
  const b = parse('views:\n  - type: table\n    sort:\n      - property: rating\n        direction: DESC\n');
  assert.equal(names(runBase(b, notes, { now: NOW })).at(-1), 'Idea');
  assert.equal(names(runBase(b, notes, { now: NOW, sort: { id: 'note.rating', dir: 'ASC' } })).at(-1), 'Idea');
});

test('run: columns, display names, formulas, editable keys, raw values', () => {
  const r = runBase(
    parse('filters: file.hasTag("book")\nformulas:\n  double: rating * 2\n  bad: shout(rating)\nproperties:\n  formula.double:\n    displayName: Twice\n  rating:\n    displayName: Stars\nviews:\n  - type: table\n    order: [file.name, rating, formula.double, formula.bad, status, file.mtime, file.tags]\n'),
    notes,
    { now: NOW },
  );
  assert.deepEqual(r.columns.map(c => c.label), ['Name', 'Stars', 'Twice', 'bad', 'status', 'Modified', 'Tags']);
  assert.deepEqual(r.columns.map(c => c.key), [null, 'rating', null, null, 'status', null, null]);
  const dune = r.groups[0].rows.find(x => x.title === 'Dune');
  assert.deepEqual(dune.cells[1], { t: 'number', v: 5 });
  assert.deepEqual(dune.cells[2], { t: 'number', v: 10 });
  assert.equal(dune.cells[3].t, 'unsupported', 'an unknown function is shown as unsupported');
  assert.deepEqual(dune.cells[4], { t: 'empty' });
  assert.equal(dune.cells[5].v, '2026-12-18 12:00:00');
  assert.deepEqual(dune.cells[6], { t: 'list', v: [{ t: 'text', v: '#book' }] });
  assert.equal(dune.raw[1], 5);
  assert.ok(r.warnings.some(w => w.includes('shout')));
});

test('run: an unsupported filter is noted and does not hide notes; default columns', () => {
  const r = runBase(parse('filters: nonsense(1)\n'), notes, { now: NOW });
  assert.equal(r.shown, 4);
  assert.ok(r.warnings.some(w => w.includes('filter nonsense(1)')));
  assert.deepEqual(r.columns.map(c => c.id).slice(0, 2), ['file.name', 'note.rating']);
});

test('run: cards, image values, view picking, views shown as a table', () => {
  const b = parse('views:\n  - type: table\n    name: T\n  - type: cards\n    name: C\n    image: cover\n    cardSize: 200\n  - type: map\n    name: M\n');
  const c = runBase(b, notes, { now: NOW, view: 'C' });
  assert.equal(c.type, 'cards');
  assert.equal(c.view, 1);
  assert.equal(c.cardSize, 200);
  assert.deepEqual(c.groups[0].rows.find(r => r.title === 'Dune').image, { kind: 'link', value: 'Dune.jpg' });
  assert.equal(runBase(b, notes, { now: NOW, view: 7 }).view, 0);
  const m = runBase(b, notes, { now: NOW, view: 2 });
  assert.equal(m.type, 'table');
  assert.ok(m.warnings[0].includes('map view'));
  assert.deepEqual(imageOf('#ff0000'), { kind: 'color', value: '#ff0000' });
  assert.equal(imageOf('https://x.dev/a.png'), null); // remote covers are never loaded
  assert.equal(imageOf(''), null);
});

test('this: the note a base is embedded in', () => {
  const me = makeNote({ path: 'Hub.md', text: '---\nfolder: Books\n---\n' });
  const b = parse('filters: file.inFolder(this.folder)\n');
  assert.deepEqual(names(runBase(b, notes, { now: NOW, thisNote: me })), ['Dune', 'Emma', 'Ulysses']);
});

test('property ids', () => {
  assert.equal(canon('price'), 'note.price');
  assert.equal(canon('file.name'), 'file.name');
  assert.equal(editableKey('note.price'), 'price');
  assert.equal(editableKey('file.name'), null);
  assert.equal(editableKey('formula.x'), null);
  assert.equal(label('file.name'), 'Name');
  assert.equal(label('note.reading-status'), 'reading-status');
});

test('security: a runaway cell shows "too complex" and the rest of the view still renders', () => {
  const l = `[${Array(100).fill(1).join(',')}]`;
  const b = parse(`formulas:\n  heavy: '${l}.map(${l}.map(${l}.map(value)))'\nviews:\n  - type: table\n    order: [file.name, formula.heavy, rating]\n`);
  const r = runBase(b, notes, { now: NOW });
  const dune = r.groups[0].rows.find(x => x.title === 'Dune');
  assert.equal(dune.cells[1].t, 'unsupported');
  assert.match(dune.cells[1].reason, /too complex/);
  assert.deepEqual(dune.cells[2], { t: 'number', v: 5 });
  assert.equal(r.shown, 4);
});

test('security: a filter that is too complex is noted and hides nothing', () => {
  const l = `[${Array(100).fill(1).join(',')}]`;
  const r = runBase(parse(`filters: '${l}.map(${l}.map(${l}.map(value))).length > 0'\n`), notes, { now: NOW });
  assert.equal(r.shown, 4);
  assert.ok(r.warnings.some(w => w.includes('too complex')));
});

test('the demo vault: Books.base runs on the five book notes in all three views', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const dir = new URL('../media/demo-vault/', import.meta.url);
  const demo = readdirSync(new URL('Books/', dir))
    .filter(f => f.endsWith('.md'))
    .map(f => makeNote({ path: `Books/${f}`, text: readFileSync(new URL(`Books/${f}`, dir), 'utf8') }));
  const b = parse(readFileSync(new URL('Books.base', dir), 'utf8'));
  const lib = runBase(b, demo, { now: NOW });
  assert.equal(lib.shown, 5);
  assert.deepEqual(names(lib).slice(0, 2), ['Frankenstein', 'Dracula'], 'sorted by rating, best first');
  assert.equal(lib.warnings.length, 0);
  assert.equal(lib.columns[5].label, 'Length');
  assert.equal(lib.groups[0].rows[0].cells[5].v, 'short');
  const by = runBase(b, demo, { now: NOW, view: 1 });
  assert.deepEqual(by.groups.map(g => g.label), ['read', 'reading', 'to read']);
  const shelf = runBase(b, demo, { now: NOW, view: 2 });
  assert.equal(shelf.type, 'cards');
  assert.deepEqual(shelf.groups[0].rows[0].image, { kind: 'link', value: 'dracula.svg' });
});
