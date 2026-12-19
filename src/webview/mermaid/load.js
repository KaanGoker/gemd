// @ts-check
// Loads dist/mermaid.js on first use and renders diagrams one at a time. Rendered pictures are kept by source and
// theme. The picture is cleaned before it goes on the page: no scripts, no event handlers, no outside addresses.

let src = '';
// The page runs only scripts that carry its nonce; this module is part of the script that has it.
const nonce =
  (typeof document !== 'undefined' && /** @type {HTMLScriptElement | null} */ (document.currentScript)?.nonce) || '';
let loading = /** @type {Promise<void> | null} */ (null);
let queue = Promise.resolve();
let seq = 0;
const cache = new Map();

/** @param {string} uri where the host serves dist/mermaid.js */
export const setMermaidSrc = uri => {
  src = uri;
};

function load() {
  if (window.gemdMermaid) return Promise.resolve();
  loading ??= new Promise((ok, fail) => {
    if (!src) return fail(new Error('Mermaid is not available.'));
    const s = document.createElement('script');
    s.nonce = nonce;
    s.src = src;
    s.onload = () => ok();
    s.onerror = () => {
      loading = null;
      fail(new Error('Mermaid could not be loaded.'));
    };
    document.head.append(s);
  });
  return loading;
}

const isDark = () => !/\bvscode-(high-contrast-)?light\b/.test(document.body.className);

const BAD_TAG = new Set(['script', 'iframe', 'object', 'embed', 'img', 'image', 'audio', 'video', 'link', 'style']);

/**
 * Walk the picture (inert, in a template) and drop what could run or load something. A picture too
 * big to check whole is refused.
 * @param {string} svg
 * @returns {string}
 */
function cleanSvg(svg) {
  const t = document.createElement('template');
  t.innerHTML = svg;
  const all = [...t.content.querySelectorAll('*')];
  if (all.length > 20000) throw new Error('it has too many parts');
  for (const e of all) {
    if (BAD_TAG.has(e.localName) && !(e.localName === 'style' && e.closest('svg'))) {
      e.remove();
      continue;
    }
    for (const a of [...e.attributes]) {
      const n = a.name.toLowerCase(),
        v = a.value.trim().toLowerCase();
      if (n.startsWith('on') || ((n === 'href' || n === 'xlink:href' || n === 'src') && !v.startsWith('#')))
        e.removeAttribute(a.name);
      else if (/url\(\s*['"]?\s*(https?:|\/\/|data:)/.test(v)) e.removeAttribute(a.name);
    }
  }
  const style = [...t.content.querySelectorAll('style')];
  for (const s of style) {
    const css = (s.textContent || '').replace(/@import[^;]*;?/gi, '');
    s.textContent = css.replace(/url\([^)]*\)/gi, '');
  }
  return t.innerHTML;
}

/**
 * The picture for a diagram source: resolves to svg text, rejects with the message of the parser.
 * @param {string} source
 * @returns {Promise<string>}
 */
export function renderDiagram(source) {
  const dark = isDark(),
    key = (dark ? 'd' : 'l') + source;
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  const job = queue.then(async () => {
    await load();
    const id = 'gmd' + ++seq;
    try {
      const draw = /** @type {NonNullable<Window['gemdMermaid']>} */ (window.gemdMermaid);
      const svg = cleanSvg(await draw(id, source, dark));
      if (cache.size > 50) cache.clear();
      cache.set(key, svg);
      return svg;
    } finally {
      document.getElementById(id)?.remove();
      document.getElementById('d' + id)?.remove();
    }
  });
  queue = job.then(
    () => {},
    () => {},
  );
  return job;
}
