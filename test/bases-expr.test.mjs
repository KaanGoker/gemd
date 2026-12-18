import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/core/bases/evaluate.mjs';
import { tokenize, parseExpr } from '../src/core/bases/expr.mjs';
import { Unsupported, BDate, Link, parseDate, dateText } from '../src/core/bases/types.mjs';
import { makeNote, noteFinder } from '../src/core/bases/note.mjs';

const T = new Date(2026, 11, 18, 12, 0, 0).getTime();
const a = makeNote({
  path: 'Books/Dune.md',
  text: '---\ntitle: Dune\nrating: 5\npages: 412\nread: true\nauthor: "[[Frank Herbert]]"\nfinished: 2026-12-01\ntags: [scifi, classic]\n---\nSee [[Other]] and #inline/tag here.\n```\n#notatag [[nolink]]\n```\n',
  ctime: new Date(2026, 0, 2).getTime(),
  mtime: T - 3 * 864e5,
});
const b = makeNote({ path: 'Other.md', text: 'No front matter, links [[Dune]].', mtime: T });
const find = noteFinder([a, b]);
const ev = (src, note = a, extra = {}) =>
  evaluate(src, { note, thisNote: null, now: T, formulas: {}, cache: new Map(), find, ...extra });

test('tokenizer: numbers, strings, operators and regular expressions', () => {
  assert.deepEqual(tokenize('a >= 1.5 && "x\\"y"').map(t => t.v), ['a', '>=', 1.5, '&&', 'x"y']);
  assert.equal(tokenize('"a".replace(/b+/g, "c")').find(t => t.t === 're').v.source, 'b+');
  assert.throws(() => tokenize('"open'), Unsupported);
  assert.throws(() => parseExpr('a +'), Unsupported);
  assert.throws(() => parseExpr('a b'), Unsupported);
});

test('note record: front matter, tags (also inline, not in code), links', () => {
  assert.equal(a.folder, 'Books');
  assert.equal(a.basename, 'Dune');
  assert.deepEqual(a.tags.sort(), ['classic', 'inline/tag', 'scifi']);
  assert.deepEqual(a.links.map(l => l.target), ['Other']);
  assert.equal(a.props.rating, 5);
});

test('arithmetic, comparison, logic and text', () => {
  assert.equal(ev('1 + 2 * 3'), 7);
  assert.equal(ev('(1 + 2) * 3'), 9);
  assert.equal(ev('rating >= 4 && read'), true);
  assert.equal(ev('rating < 3 || !read'), false);
  assert.equal(ev('"a" + 1'), 'a1');
  assert.equal(ev('title == "Dune"'), true);
  assert.equal(ev('missing == null'), true);
  assert.equal(ev('missing > 1'), false);
  assert.equal(ev('pages / 4'), 103);
  assert.equal(ev('-rating'), -5);
});

test('file properties and functions', () => {
  assert.equal(ev('file.name'), 'Dune.md');
  assert.equal(ev('file.basename'), 'Dune');
  assert.equal(ev('file.folder'), 'Books');
  assert.equal(ev('file.ext'), 'md');
  assert.equal(ev('file.hasTag("scifi")'), true);
  assert.equal(ev('file.hasTag("#inline")'), true, 'a parent tag matches nested tags');
  assert.equal(ev('file.hasTag("nope", "classic")'), true);
  assert.equal(ev('file.hasTag("nope")'), false);
  assert.equal(ev('file.inFolder("Books")'), true);
  assert.equal(ev('file.inFolder("Boo")'), false);
  assert.equal(ev('file.inFolder("/Books/")'), true);
  assert.equal(ev('file.hasProperty("rating")'), true);
  assert.equal(ev('file.hasProperty("nah")'), false);
  assert.equal(ev('file.hasLink("Other")'), true);
  assert.equal(ev('file.hasLink(file("Other.md"))'), true);
  assert.equal(ev('file.hasLink("Other")', b), false);
  assert.equal(ev('file.hasLink("Dune")', b), true);
  assert.equal(ev('file.tags.length'), 3);
  assert.equal(ev('note.rating + note["pages"]'), 417);
  assert.equal(ev('file.properties.rating'), 5);
});

test('strings, numbers, lists', () => {
  assert.equal(ev('title.lower().contains("un")'), true);
  assert.equal(ev('title.length'), 4);
  assert.equal(ev('title.startsWith("Du") && title.endsWith("ne")'), true);
  assert.equal(ev('"a-b-c".split("-").length'), 3);
  assert.equal(ev('"  x ".trim()'), 'x');
  assert.equal(ev('"hello world".title()'), 'Hello World');
  assert.equal(ev('"aXbX".replace("X", "-")'), 'a-b-');
  assert.equal(ev('"abc".replace(/b/, "B")'), 'aBc');
  assert.equal(ev('"abc".slice(1)'), 'bc');
  assert.equal(ev('(2.567).round(1)'), 2.6);
  assert.equal(ev('(2.5).floor() + (2.1).ceil()'), 5);
  assert.equal(ev('(0 - 3).abs()'), 3);
  assert.equal(ev('(1.5).toFixed(2)'), '1.50');
  assert.equal(ev('tags.contains("scifi")'), true);
  assert.equal(ev('tags.join(" | ")'), 'scifi | classic');
  assert.deepEqual(ev('tags.map(value + "!")'), ['scifi!', 'classic!']);
  assert.deepEqual(ev('list(1).map(value + index)'), [1]);
  assert.deepEqual(ev('tags.filter(value.length > 5)'), ['classic']);
  assert.equal(ev('list(3).reduce(acc + value, 10)'), 13);
  assert.deepEqual(ev('list(tags).reverse()'), ['classic', 'scifi']);
  assert.deepEqual(ev('[3, 1, 2].sort()'), [1, 2, 3]);
  assert.deepEqual(ev('[1, 1, 2].unique()'), [1, 2]);
  assert.equal(ev('tags.isEmpty()'), false);
  assert.equal(ev('missing.isEmpty()'), true);
  assert.equal(ev('tags[0]'), 'scifi');
});

test('dates: fields, arithmetic, format, relative', () => {
  assert.equal(ev('finished.year'), 2026);
  assert.equal(ev('finished.month'), 12);
  assert.equal(ev('finished.format("YYYY/MM/DD")'), '2026/12/01');
  assert.equal(ev('finished.format("dddd D MMMM [at] HH:mm")'), 'Tuesday 1 December at 00:00');
  assert.equal(ev('(now() - finished).days'), 17.5);
  assert.equal(ev('(today() - finished).days'), 17);
  assert.equal(dateText(ev('finished + "1 week"')), '2026-12-08');
  assert.equal(dateText(ev('finished + "1M"')), '2027-01-01');
  assert.equal(dateText(ev('date("2026-03-05") - "2d"')), '2026-03-03');
  assert.equal(ev('finished < now()'), true);
  assert.equal(ev('finished > "2026-11-01"'), true);
  assert.equal(ev('file.mtime.relative()'), '3 days ago');
  assert.equal(ev('file.ctime.date().format("YYYY-MM-DD")'), '2026-01-02');
  assert.ok(ev('now()') instanceof BDate);
  assert.equal(dateText(parseDate('2026-12-18 09:30:00')), '2026-12-18 09:30:00');
  assert.equal(parseDate('not a date'), null);
  assert.equal(parseDate('2026-13-01'), null);
});

test('links, if, global functions, formulas', () => {
  assert.ok(ev('author') instanceof Link);
  assert.equal(ev('author.path'), 'Frank Herbert');
  assert.equal(ev('link("Other", "Shown").display'), 'Shown');
  assert.equal(ev('file.asLink().path'), 'Books/Dune.md');
  assert.equal(ev('if(rating > 4, "top", "ok")'), 'top');
  assert.equal(ev('if(rating > 9, "top")'), null);
  assert.equal(ev('max(1, 5, 3) - min(4, 2)'), 3);
  assert.equal(ev('number("12") + 1'), 13);
  assert.equal(ev('escapeHTML("<a>")'), '&lt;a&gt;');
  assert.equal(ev('rating.isType("number")'), true);
  assert.equal(ev('rating.toString() + "!"'), '5!');
  assert.equal(ev('formula.double + 1', a, { formulas: { double: 'rating * 2' } }), 11);
  assert.equal(ev('formula.b', a, { formulas: { a: 'formula.b', b: '1 + formula.c', c: '2' } }), 3);
  assert.equal(ev('this.file.name', a, { thisNote: b }), 'Other.md');
});

test('unknown things throw Unsupported and nothing else', () => {
  for (const src of ['nope(1)', 'title.shout()', '1 +', 'formula.missing', 'date("x")', 'rating.foo()', '"a b"..x', 'duration("5 parsecs")'])
    assert.throws(() => ev(src), Unsupported, src);
  assert.throws(() => ev('formula.x', a, { formulas: { x: 'formula.x' } }), /itself/);
  assert.equal(ev('missing.shout()'), null, 'a method on an empty value is empty');
});

// A .base file in a cloned vault is untrusted: nothing in it may freeze the editor.
test('security: catastrophic or oversized regular expressions are Unsupported', () => {
  for (const re of ['(a+)+$', '(.*)*', '(a|a)*', '(a*)*b', '(x+x+)+y', '(a)\\1', '(?<n>a)\\k<n>', '(a{2,})+', '([a-z]+)*$'])
    assert.throws(() => ev(`"aaaaaaaaaaaaaaaaaaaaaaaa!".replace(/${re}/, "")`), Unsupported, re);
  assert.throws(() => ev(`"x".replace(/${'a'.repeat(201)}/, "")`), Unsupported, 'pattern length cap');
  assert.equal(ev('"abc".replace(/(a|b)c/, "X")'), 'aX', 'a plain group is fine');
  assert.equal(ev('"aab".replace(/a+b/, "X")'), 'X');
  assert.equal(ev('"ab12".replace(/[a-z]+/, "")'), '12');
  const long = 'x'.repeat(10001);
  assert.throws(() => ev('s.replace(/x/, "y")', a, { note: { ...a, props: { s: long } } }), /too long/);
  assert.throws(() => ev('s.split(/x/)', a, { note: { ...a, props: { s: long } } }), /too long/);
  assert.equal(ev('/x/.matches("x")'), true);
  assert.throws(() => ev('/x/.matches(s)', a, { note: { ...a, props: { s: long } } }), /too long/);
});

test('security: repeat and string or list building stop at a size cap', () => {
  assert.equal(ev('"ab".repeat(3)'), 'ababab');
  assert.throws(() => ev('"abcdefghij".repeat(10001)'), /too large/);
  assert.throws(() => ev('"x".repeat(1000).repeat(1000)'), /too large/);
  assert.throws(() => ev('list(1, 2).reduce(acc + acc, "ab")'.replace('list(1, 2)', `[${Array(40).fill(1).join(',')}]`)), /too (large|complex)/, 'stops at the cap, never grows past it');
  assert.throws(() => ev(`[${Array(40).fill(1).join(',')}].reduce([acc, acc].flat(), [1])`), /too large/);
  assert.throws(() => ev('"x".repeat(60000) + "x".repeat(60000)'), /too large/);
});

test('security: a step budget stops runaway expressions with "too complex", per evaluation', () => {
  const l = `[${Array(100).fill(1).join(',')}]`;
  const heavy = `${l}.map(${l}.map(${l}.map(value)))`;
  assert.throws(() => ev(heavy), /too complex/);
  assert.equal(ev('1 + 1'), 2, 'the next evaluation has its own budget');
});

test('security: the regular expression subset is strict', () => {
  const bad = ['(a)?', '(?:a)*', '(a|b)+', '(a){2}', '(?=a)a', '(?!a)b', '(?<=a)b', '(?<!a)b', '\\d+\\d+', '.*.*', 'a*b?a*', '[a-c]+[b-d]+', 'a+a?', '(a*)(a*)', '\\w+\\d*', '\\1(a)', '*a', 'a**'];
  for (const re of bad) assert.throws(() => parseExpr(`/${re}/`), Unsupported, re);
  const good = ['abc', '^a.c$', 'a*ba*', '(a|b)(c|d)', '[a-c]+[x-z]+', '\\d+-\\d+', '(a+)b', '(?:foo|bar)baz', 'a{2,3}b', '\\bword\\b', '[^a]+a', '(?<n>x)y', 'a+?b', '\\d{4}-\\d{2}'];
  for (const re of good) assert.doesNotThrow(() => parseExpr(`/${re}/`), re);
});
