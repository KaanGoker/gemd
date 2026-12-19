// @ts-check
// Note and base embeds (`![[Note]]`, `![[Note#Heading]]`, `![[File.base#View]]`) that stay current: the host reads
// each embedded file for its note's webview and sends it again when that file changes, on disk or unsaved in another
// editor. Board embeds have their own live path (embeddedBoards.js).
const vscode = require('vscode');
const { section } = require('../core/links.mjs');

/**
 * @param {(m: ToWebview) => unknown} post
 * @param {(u: import("vscode").Uri) => Promise<string>} read the text of a file, open editors first
 * @param {import("vscode").Uri} self the note that holds the embeds (its own text is never resent)
 * @returns {{ add(name: string, uri: import("vscode").Uri, sub: string, base: boolean): void,
 *   changed(uri: import("vscode").Uri): void, dispose(): void }}
 */
function liveEmbeds(post, read, self) {
  const items = new Map(),
    timers = new Map();
  const send = async (name, it) => {
    let body = null;
    try {
      const raw = await read(it.uri);
      body = it.base ? raw : section(raw, it.sub);
    } catch {
      /* unreadable: shown as missing */
    }
    post({ type: 'embedded', name, text: body, board: false, base: it.base });
  };
  const changed = uri => {
    const k = uri.toString();
    if (k === self.toString()) return;
    for (const [name, it] of items)
      if (it.uri.toString() === k) {
        clearTimeout(timers.get(name));
        timers.set(
          name,
          setTimeout(() => send(name, it), 150),
        );
      }
  };
  const sub = vscode.workspace.onDidChangeTextDocument(e => changed(e.document.uri));
  return {
    add: (name, uri, sub, base) => items.set(name, { uri, sub, base }),
    changed,
    dispose() {
      sub.dispose();
      for (const t of timers.values()) clearTimeout(t);
    },
  };
}

module.exports = { liveEmbeds };
