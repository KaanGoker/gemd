// @ts-check
// The Mermaid bundle (dist/mermaid.js): loaded into the note's webview only when a note has a mermaid block. It
// leaves one function on window, `gemdMermaid(id, source, dark)`, which resolves to an SVG string or rejects with the
// parser's message. Strict security level: no HTML in labels, no click handlers.
import mermaid from 'mermaid';

/** @type {boolean | null} */
let lastDark = null;

/**
 * @param {string} id
 * @param {string} source
 * @param {boolean} dark
 * @returns {Promise<string>}
 */
window.gemdMermaid = async (id, source, dark) => {
  if (lastDark !== dark) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
    });
    lastDark = dark;
  }
  await mermaid.parse(source);
  const { svg } = await mermaid.render(id, source);
  return svg;
};
