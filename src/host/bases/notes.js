// @ts-check
// The notes of the vault as Base records (file facts, properties, tags, links), read once and kept current: a change
// to a note drops its record, and the listeners hear about it a moment later.
const vscode = require('vscode');
const { makeNote } = require('../../core/bases/note.mjs');
const { vaultIndex } = require('../vaultIndex.js');
const { abs, readText, rel } = require('../workspace.js');

const records = new Map(),
  listeners = new Set();
let timer,
  version = 0;

const openText = uri => vscode.workspace.textDocuments.find(d => d.uri.toString() === uri.toString())?.getText();

async function record(path) {
  const uri = abs(path);
  try {
    const [text, st] = [openText(uri) ?? (await readText(uri)), await vscode.workspace.fs.stat(uri)];
    return makeNote({ path, text, ctime: st.ctime, mtime: st.mtime, size: st.size });
  } catch {
    return null;
  }
}

/**
 * Every note of the vault as a record.
 * @returns {Promise<import('../../core/bases/note.mjs').BaseNote[]>}
 */
async function loadNotes() {
  const paths = (await vaultIndex()).paths().filter(p => /\.md$/i.test(p));
  const missing = paths.filter(p => !records.has(p));
  for (let i = 0; i < missing.length; i += 48)
    await Promise.all(
      missing.slice(i, i + 48).map(async p => {
        const r = await record(p);
        if (r) records.set(p, r);
      }),
    );
  const live = new Set(paths);
  for (const p of records.keys())
    if (!live.has(p)) {
      records.delete(p);
      version++;
    }
  if (missing.length) version++;
  return paths.map(p => records.get(p)).filter(Boolean);
}

/**
 * Something changed at `uri`: its record is read again next time, and the open bases refresh shortly.
 * @param {import("vscode").Uri} uri
 */
function touch(uri) {
  const p = rel(uri);
  if (p == null || !/\.(md|base)$/i.test(p)) return;
  records.delete(p);
  version++;
  clearTimeout(timer);
  timer = setTimeout(() => listeners.forEach(f => f()), 250);
}

/**
 * @param {() => void} f
 * @returns {{ dispose(): void }}
 */
function onNotesChanged(f) {
  listeners.add(f);
  return { dispose: () => listeners.delete(f) };
}

/**
 * Watchers that keep the records current: files on disk, and notes edited in an open editor.
 * @returns {import("vscode").Disposable[]}
 */
function watchNotes() {
  const w = vscode.workspace.createFileSystemWatcher('**/*.{md,base}');
  return [
    w,
    w.onDidChange(touch),
    w.onDidCreate(touch),
    w.onDidDelete(touch),
    vscode.workspace.onDidChangeTextDocument(e => e.contentChanges.length && touch(e.document.uri)),
  ];
}

// Changes whenever a note record changes; a worker that holds the notes of this version needs no new copy.
const notesVersion = () => version;

module.exports = { loadNotes, notesVersion, onNotesChanged, watchNotes };
