// @ts-check
// Runs Base evaluations in a worker thread with a hard deadline. A request that is not answered in time stops the
// worker (`terminate`), answers "too complex", and the next request starts a fresh worker. Requests run one at a time.
const { Worker } = require('worker_threads');

/**
 * @typedef {{ result?: any, error?: string, tooComplex?: boolean }} Out
 */

/**
 * @param {string} file the worker script
 * @param {{ timeoutMs?: number, workerEnv?: Record<string, string> }} [opts]
 * @returns {{ run(req: any, notes: any[], version: number): Promise<Out>, stop(): void }}
 */
function createRunner(file, { timeoutMs = 1000, workerEnv } = {}) {
  let worker = null,
    sent = -1, // the notes version the live worker already holds
    seq = 0,
    chain = Promise.resolve();
  const stop = () => {
    const w = worker;
    worker = null;
    sent = -1;
    if (w) w.terminate();
  };
  const job = (req, notes, version) =>
    new Promise(resolve => {
      if (!worker) {
        // The worker never sees the host environment: only what the caller passes (tests use this for the
        // unsafe switch), so no outside variable can turn the regex and size guards off.
        worker = new Worker(file, { env: { ...(workerEnv || {}) } });
        worker.unref();
        sent = -1;
      }
      const me = worker,
        id = ++seq;
      const finish = out => {
        clearTimeout(timer);
        me.off('message', onMessage);
        me.off('error', onError);
        me.off('exit', onExit);
        resolve(out);
      };
      const onMessage = m => m.id === id && finish(m.error ? { error: m.error } : { result: m.result });
      const onError = e => {
        if (worker === me) stop();
        finish({ error: String(e?.message || e) });
      };
      const onExit = () => {
        if (worker === me) worker = null;
        finish({ error: 'The base evaluator stopped.' });
      };
      const timer = setTimeout(() => {
        if (worker === me) stop();
        finish({ tooComplex: true, error: 'This base is too complex to evaluate.' });
      }, timeoutMs);
      me.on('message', onMessage);
      me.on('error', onError);
      me.on('exit', onExit);
      me.postMessage({ id, ...req, ...(sent === version ? {} : { notes, version }) });
      sent = version;
    });
  return {
    run(req, notes, version) {
      const p = chain.then(() => job(req, notes, version));
      chain = p.then(
        () => {},
        () => {},
      );
      return p;
    },
    stop,
  };
}

module.exports = { createRunner };
