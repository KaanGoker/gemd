// @ts-check
// The open notes by uri, so a link to `Note#Heading` can scroll there once its webview is ready.

// Open notes by uri, so a link to `Note#Heading` can scroll there once its webview is ready.
const panels = new Map(),
  reveals = new Map();

/**
 * @param {import("vscode").Uri} uri
 * @param {any} sub
 * @param {any} line
 */
function reveal(uri, sub, line) {
  const p = panels.get(uri.toString());
  if (p?.ready) p.panel.webview.postMessage({ type: 'reveal', sub, line });
  else reveals.set(uri.toString(), { sub, line });
}

// A change to a board file: every note that embeds that board redraws it.
/**
 * @param {import("vscode").Uri} uri
 */
const boardFile = uri => {
  for (const p of panels.values()) p.board?.(uri);
};

module.exports = { boardFile, panels, reveal, reveals };
