// @ts-check
// The Base evaluator, run in a worker thread: parse the base, run one view over the notes, answer with a plain
// result. The host stops this thread when it takes too long, so nothing in a .base file can freeze VS Code.
const { parentPort } = require('worker_threads');
const { parseBase } = require('../../core/bases/parse.mjs');
const { runBase } = require('../../core/bases/run.mjs');

let notes = [];

parentPort.on('message', m => {
  if (m.notes) notes = m.notes;
  parentPort.postMessage({ id: m.id, begun: true }); // the deadline of the host starts here
  const parsed = parseBase(String(m.source));
  if (!parsed.base) return parentPort.postMessage({ id: m.id, error: parsed.error });
  try {
    const result = runBase(parsed.base, notes, { view: m.view, sort: m.sort, thisNote: m.thisNote });
    parentPort.postMessage({ id: m.id, result });
  } catch (err) {
    parentPort.postMessage({ id: m.id, error: String(err?.message || err) });
  }
});
