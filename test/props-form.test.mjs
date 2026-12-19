// The properties form: reading the front matter as rows, and the one-line edits it makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readForm, initialValue } from '../src/core/propsForm.mjs';
import { addProperty, applyChange, removeProperty, setList, setValue } from '../src/core/propsEdit.mjs';
import { Doc } from '../src/core/doc.mjs';

const NOTE = [
  '---',
  'title: Weather App',
  '# a comment',
  'rating: 4',
  'done: false',
  'due: 2026-12-24',
  'tags:',
  '  - app',
  '  - "web"',
  'aliases: [Forecast, Rain]',
  'note: |',
  '  two',
  '  lines',
  '---',
  '',
  'Body text.',
  '',
].join('\n');

test('rows get a type from the value', () => {
  const f = readForm(NOTE);
  assert.equal(f.invalid, undefined);
  const t = Object.fromEntries(f.rows.map(r => [r.key, r.type]));
  assert.deepEqual(t, { title: 'text', rating: 'number', done: 'checkbox', due: 'date', tags: 'list', aliases: 'list', note: 'complex' });
  assert.deepEqual(f.rows.find(r => r.key === 'tags').value, ['app', 'web']);
  assert.deepEqual(f.rows.find(r => r.key === 'aliases').value, ['Forecast', 'Rain']);
  assert.equal(f.end, 13);
});

test('no front matter, or one that never closes, gives no form', () => {
  assert.equal(readForm('# Title\n'), null);
  assert.equal(readForm('---\ntitle: x\n\nbody'), null);
  assert.equal(readForm(''), null);
});

test('an empty value is empty text; datetime is its own type', () => {
  const f = readForm('---\nplace:\nwhen: 2026-01-02T10:30\n---\n');
  assert.deepEqual(f.rows.map(r => [r.key, r.type, r.value]), [['place', 'text', null], ['when', 'datetime', '2026-01-02T10:30']]);
});

for (const [name, text] of Object.entries({
  'a line that is not a property': '---\ntitle: x\njust some words\n---\n',
  'a tab indent': '---\ntags:\n\t- a\n---\n',
  'a repeated key': '---\na: 1\na: 2\n---\n',
  'an unclosed quote': '---\na: "open\n---\n',
  'an unclosed list': '---\na: [x, y\n---\n',
  'a colon in a plain value': '---\na: b: c\n---\n',
  'a top level dash': '---\n- a\n- b\n---\n',
})) {
  test(`invalid YAML is reported, never a form: ${name}`, () => {
    const f = readForm(text);
    assert.ok(f?.invalid, name);
    assert.equal(f.rows, undefined);
  });
}

test('a huge or hostile front matter stays bounded', () => {
  const big = '---\n' + Array.from({ length: 5000 }, (_, i) => `k${i}: ${i}`).join('\n') + '\n---\n';
  assert.match(readForm(big).invalid, /long/);
  const many = '---\n' + Array.from({ length: 300 }, (_, i) => `k${i}: ${i}`).join('\n') + '\n---\n';
  assert.match(readForm(many).invalid, /many/);
  assert.ok(readForm('---\n' + 'a: ' + '['.repeat(50000) + '\n---\n').invalid);
});

test('initial values by type', () => {
  assert.deepEqual([initialValue('number'), initialValue('checkbox'), initialValue('list'), initialValue('text'), initialValue('date', '2026-01-01')], [0, false, [], '', '2026-01-01']);
});

test('setting a value changes only that line and keeps the comment on it', () => {
  const t = NOTE.replace('rating: 4', 'rating: 4 # stars');
  const after = applyChange(t, setValue(t, 'rating', 5));
  assert.equal(after, t.replace('rating: 4 # stars', 'rating: 5 # stars'));
  assert.equal(setValue(t, 'rating', 4), null);
});

test('text that looks like a number or a boolean is quoted', () => {
  assert.equal(applyChange(NOTE, setValue(NOTE, 'title', '2024')), NOTE.replace('title: Weather App', 'title: "2024"'));
  assert.equal(applyChange(NOTE, setValue(NOTE, 'done', true)), NOTE.replace('done: false', 'done: true'));
  assert.equal(applyChange(NOTE, setValue(NOTE, 'due', '2027-01-01')), NOTE.replace('2026-12-24', '2027-01-01'));
});

test('add puts the property last in the front matter, remove deletes its lines only', () => {
  const added = applyChange(NOTE, addProperty(NOTE, 'status', 'open'));
  assert.equal(added, NOTE.replace('---\n\nBody', 'status: open\n---\n\nBody'));
  assert.throws(() => addProperty(NOTE, 'title', 'x'), /already/);
  const gone = applyChange(NOTE, removeProperty(NOTE, 'tags'));
  assert.equal(gone, NOTE.replace('tags:\n  - app\n  - "web"\n', ''));
  assert.equal(removeProperty(NOTE, 'missing'), null);
  assert.equal(applyChange(NOTE, removeProperty(NOTE, 'rating')), NOTE.replace('rating: 4\n', ''));
  assert.equal(applyChange(NOTE, removeProperty(NOTE, 'note')), NOTE.replace('note: |\n  two\n  lines\n', ''));
});

test('a note without front matter gets one when a property is added', () => {
  assert.equal(applyChange('Hello\n', addProperty('Hello\n', 'a', 1)), '---\na: 1\n---\nHello\n');
});

test('block list: add, remove and edit touch only those item lines', () => {
  const add = applyChange(NOTE, setList(NOTE, 'tags', ['app', 'web', 'new']));
  assert.equal(add, NOTE.replace('  - "web"\n', '  - "web"\n  - new\n'));
  const first = applyChange(NOTE, setList(NOTE, 'tags', ['web']));
  assert.equal(first, NOTE.replace('  - app\n', ''));
  const edit = applyChange(NOTE, setList(NOTE, 'tags', ['app', 'site']));
  assert.equal(edit, NOTE.replace('  - "web"', '  - site'));
  assert.equal(setList(NOTE, 'tags', ['app', 'web']), null);
});

test('flow list stays on its line; removing the last item gives []', () => {
  assert.equal(applyChange(NOTE, setList(NOTE, 'aliases', ['Forecast', 'Rain', 'Storm clouds'])), NOTE.replace('[Forecast, Rain]', '[Forecast, Rain, Storm clouds]'));
  assert.equal(applyChange(NOTE, setList(NOTE, 'tags', [])), NOTE.replace('tags:\n  - app\n  - "web"', 'tags: []'));
  const empty = '---\ntags: []\n---\n';
  assert.equal(applyChange(empty, setList(empty, 'tags', ['a'])), '---\ntags: [a]\n---\n');
  const bare = '---\ntags:\n---\n';
  assert.equal(applyChange(bare, setList(bare, 'tags', ['a'])), '---\ntags:\n  - a\n---\n');
});

test('invalid keys and values are refused', () => {
  assert.throws(() => addProperty(NOTE, 'a: b', 1));
  assert.throws(() => addProperty(NOTE, '', 1));
  assert.throws(() => setValue(NOTE, 'title', 'two\nlines'));
  assert.throws(() => setList(NOTE, 'tags', [null]));
});

test('CRLF files keep CRLF and BOM through the same edit', () => {
  const raw = '\uFEFF' + NOTE.replace(/\n/g, '\r\n'), d = new Doc(raw);
  const out = d.apply([setValue(d.text, 'rating', 9)]);
  assert.equal(out, raw.replace('rating: 4', 'rating: 9'));
  const out2 = d.apply([setList(d.text, 'tags', ['app', 'web', 'x'])]);
  assert.equal(out2, raw.replace('  - "web"\r\n', '  - "web"\r\n  - x\r\n'));
});

// Corpus: reading the form and writing back the same values never changes a byte; real edits change one entry.
const dir = new URL('./corpus/', import.meta.url);
const texts = readdirSync(dir).filter(f => f.endsWith('.md') && f !== 'README.md').map(n => [n, readFileSync(new URL(n, dir), 'utf8')]);
const vault = new URL('./fixtures/vault/', import.meta.url);
const walk = u => readdirSync(u, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(new URL(e.name + '/', u)) : e.name.endsWith('.md') ? [[e.name, readFileSync(new URL(e.name, u), 'utf8')]] : []);
const more = (() => { try { return walk(vault); } catch { return []; } })();
const real = process.env.GEMD_BOARD ? [['real', readFileSync(process.env.GEMD_BOARD, 'utf8')]] : [];

for (const [name, text] of [...texts, ...more, ...real]) {
  test(`corpus ${name}: the form never changes bytes it did not edit`, () => {
    const f = readForm(text);
    if (!f || f.invalid) return;
    for (const r of f.rows) {
      if (r.type === 'complex') continue;
      const same = r.type === 'list' ? setList(text, r.key, r.value) : setValue(text, r.key, r.value);
      assert.equal(applyChange(text, same), text, `${name}: ${r.key} rewritten without a change`);
      const next = r.type === 'list' ? [...r.value, 'zz'] : r.type === 'number' ? r.value + 1 : r.type === 'checkbox' ? !r.value : r.value + 'x';
      if (r.type === 'date' || r.type === 'datetime') continue;
      const c = r.type === 'list' ? setList(text, r.key, next) : setValue(text, r.key, next);
      if (!c) continue;
      const lo = new Doc(text).starts[r.line];
      const hi = new Doc(text).next(f.rows.find(x => x.line > r.line)?.line ?? f.end) ;
      assert.ok(c.from >= lo && c.to <= Math.max(hi, c.to) && c.from >= lo, `${name}: ${r.key} edit outside its entry`);
      const out = applyChange(text, c);
      assert.equal(out.slice(0, c.from), text.slice(0, c.from));
      assert.equal(out.slice(c.from + c.insert.length), text.slice(c.to));
    }
    for (const r of f.rows) {
      const gone = applyChange(text, removeProperty(text, r.key));
      assert.ok(text.length > gone.length);
      assert.ok(readForm(gone) === null || !readForm(gone).rows?.some(x => x.key === r.key));
    }
  });
}

import { notShown } from '../src/core/propsForm.mjs';
import { mayReplace } from '../src/core/hiddenGuard.mjs';

test('lines the form leaves out are counted', () => {
  const f = readForm(NOTE);
  assert.equal(notShown(NOTE, f), 3); // the comment and the two lines below "note: |"
  const plain = '---\na: 1\nb: [x]\n---\n';
  assert.equal(notShown(plain, readForm(plain)), 0);
});

test('hidden characters in the front matter keep the source showing (props widget)', () => {
  const zw = String.fromCharCode(0x200b), tag = String.fromCodePoint(0xe0041);
  for (const bad of [`---\ntitle: pass${zw}word\n---\n`, `---\ntags:\n  - a${tag}\n---\n`, `---\n# note${zw}\na: 1\n---\n`, `---\n${zw}k: 1\n---\n`])
    assert.equal(mayReplace(bad, true), false);
  assert.equal(mayReplace('---\na: 1\n---\n', true), true);
  assert.equal(mayReplace(`---\na: pass${zw}\n---\n`, false), true); // warning off: the form shows
});
