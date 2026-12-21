import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

// The preview modules are browser code; bundled here so the real decorations of a note can be read without a page.
const dir = mkdtempSync(join(tmpdir(), 'gemd-preview-'));
const outfile = join(dir, 'preview.mjs');
await build({
  stdin: {
    contents: `export { miniMarkdown } from './src/webview/preview/noteEmbed.js';
      export { nodeDecorations } from './src/webview/preview/markdownNodes.js';
      export { EditorState } from '@codemirror/state';
      export { markdown, markdownLanguage } from '@codemirror/lang-markdown';
      export { ensureSyntaxTree } from '@codemirror/language';`,
    resolveDir: fileURLToPath(new URL('..', import.meta.url)),
  },
  bundle: true, outfile, format: 'esm', platform: 'node', logLevel: 'silent',
});
// The modules look at the page once while they load; nothing here draws, so an empty stand-in is enough.
const page = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : page), apply: () => page, set: () => true });
Object.assign(globalThis, { document: page, window: globalThis, acquireVsCodeApi: () => page });
const m = await import(pathToFileURL(outfile).href);
rmSync(dir, { recursive: true });

const replaced = text => {
  const state = m.EditorState.create({ doc: text, extensions: [m.markdown({ base: m.markdownLanguage })] });
  const out = [];
  const ctx = {
    state, doc: state.doc, fm: 0, active: new Set(), isActive: () => false, line() {}, folded: new Set(), codeLines: new Set(),
    add: (from, to, deco) => { if (deco.point && from < to) out.push([from, to, deco.spec.widget?.text]); },
  };
  m.ensureSyntaxTree(state, text.length).iterate({ enter: n => m.nodeDecorations(ctx, n) });
  return out;
};

test('a callout without a title shows its type, and nothing else touches the marker', () => {
  const text = '> [!comment]\n> hello';
  // The quote mark takes 0 to 2, the `[!comment]` marker 2 to 12.
  const onMarker = replaced(text).filter(([from, to]) => from < 12 && to > 2);
  assert.deepEqual(onMarker, [[2, 12, 'Comment']]);
});

test('a real link in a callout title is still drawn as a link', () => {
  const text = '> [!note] see [site](https://example.com)\n> x';
  assert.ok(replaced(text).some(([from, to]) => text.slice(from, to) === 'https://example.com'));
});

test('an embedded note marks hidden characters in code too, in a closed and an open fence', () => {
  const zero = String.fromCharCode(0x200b);
  for (const end of ['\n```', '']) assert.match(m.miniMarkdown('```\na' + zero + 'b' + end), /class="cm-hidden"/);
  assert.doesNotMatch(m.miniMarkdown('```\nab\n```'), /cm-hidden/);
});
