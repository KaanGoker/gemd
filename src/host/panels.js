// @ts-check
// The open notes by uri, so a link to `Note#Heading` can scroll there once its webview is ready.

/**
 * @typedef {object} OpenNote
 * @property {import("vscode").WebviewPanel} panel
 * @property {boolean} ready True once the webview has asked for its text.
 * @property {(uri: import("vscode").Uri) => void} [board] Redraws the embeds of the board file `uri`.
 */

/** @type {Map<string, OpenNote>} */
const panels = new Map();
/** @type {Map<string, { sub?: string, line?: number }>} Reveals that wait for their webview. */
const reveals = new Map();

/**
 * @param {import("vscode").Uri} uri
 * @param {string} [sub] a heading or `^block` to scroll to
 * @param {number} [line] a 0-based line to scroll to
 */
function reveal(uri, sub, line) {
  const p = panels.get(uri.toString());
  if (p?.ready) p.panel.webview.postMessage({ type: 'reveal', sub, line });
  else reveals.set(uri.toString(), { sub, line });
}

/**
 * A change to a board file: every note that embeds that board redraws it.
 * @param {import("vscode").Uri} uri
 */
const boardFile = uri => {
  for (const p of panels.values()) p.board?.(uri);
};

module.exports = { boardFile, panels, reveal, reveals };
