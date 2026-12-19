// @ts-check
// One question to a Base: its text, the view, a view-only sort; the answer is a plain result for the webview.
const V = require('../../core/vault.mjs');
const { makeNote } = require('../../core/bases/note.mjs');
const { vaultIndex } = require('../vaultIndex.js');
const { abs, rel } = require('../workspace.js');
const { loadNotes, notesVersion } = require('./notes.js');
const { createRunner } = require('./runner.js');

let runner = null;

/**
 * Where the worker script is: dist/basesWorker.js of the extension (or any file, for tests).
 * @param {string} file
 * @param {{ timeoutMs?: number, workerEnv?: Record<string, string> }} [opts]
 */
function configureRunner(file, opts) {
  runner?.stop();
  runner = createRunner(file, opts);
}

// Cover images that are links to attachments become webview addresses; the rest stays as it is.
async function withImages(result, webview) {
  const ix = await vaultIndex();
  for (const g of result.groups)
    for (const row of g.rows) {
      const img = row.image;
      if (img?.kind !== 'link') continue;
      const p = V.resolve(ix, img.value, row.path);
      row.image = p ? { kind: 'url', value: webview.asWebviewUri(abs(p)).toString() } : null;
    }
}

/**
 * @param {{ source: string, view?: number | string, sort?: { id?: unknown, dir?: unknown } | null,
 *   uri: import("vscode").Uri,
 *   webview: import("vscode").Webview }} q
 * @returns {Promise<import('./runner.js').Out>}
 */
async function runQuery({ source, view, sort, uri, webview }) {
  if (!runner) throw new Error('The base evaluator is not set up.');
  const notes = await loadNotes(),
    path = rel(uri),
    // `this` is the note the base sits in; a .base file is only itself.
    thisNote = notes.find(n => n.path === path) || (path ? makeNote({ path, text: '' }) : null);
  /** @type {{ id: string, dir: 'ASC' | 'DESC' } | null} */
  const s = sort && typeof sort.id === 'string' ? { id: sort.id, dir: sort.dir === 'DESC' ? 'DESC' : 'ASC' } : null;
  const out = await runner.run({ source, view, sort: s, thisNote }, notes, notesVersion());
  if (out.result) await withImages(out.result, webview);
  return out;
}

module.exports = { configureRunner, runQuery };
