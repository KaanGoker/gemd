# Architecture

Gemd is a VS Code custom editor. This page explains where the code lives, how an edit travels, and the decisions behind both.

## Four folders, four places to run

| Folder | Runs in | Job |
|---|---|---|
| `src/host` | VS Code's extension host (Node.js) | Registers the editors and commands, owns the vault index, talks to files |
| `src/webview` | The editor page (a sandboxed browser frame) | Draws notes, boards, bases and the graph, and turns actions into edits |
| `src/core` | Anywhere | Pure functions on text: Kanban edits, links, diffs, dates, Bases formulas |
| `src/mcp` | A separate Node.js process | The server that agents talk to over stdio |

`core` imports nothing from VS Code or the DOM. The board, the agent server and the tests therefore call the same functions: a card moved by hand and a card moved by an agent go through the same code.

esbuild bundles each entry file into `dist/`. The graph, the Bases page and the Bases worker are separate bundles, loaded only when they are needed.

## How an edit travels

1. You drag a card. The board view asks `core/kanban.mjs` for the edit and gets back a list of ranges with their new text.
2. The webview sends the ranges to the host, not the new document.
3. `host/noteSync.js` applies them as one `WorkspaceEdit`, so undo, the dirty state and other editors work as for any text file. Edits are queued and applied one after the other.
4. The file is saved 300 ms later, as Obsidian does. That matters: VS Code reloads a clean document when a file changes on disk, but not one with unsaved edits. Saving soon keeps the window for conflicts with an agent or a sync tool small.

If VS Code refuses an edit, the webview gets the document again, so the page never drifts from the file.

## When something else changes the file

An agent, git, Obsidian or a sync tool writes to disk, VS Code reloads the document, and the host sends the new text to the webview.

- **What changed.** `core/changes.mjs` compares the new text with what you last saw (a Myers line diff) and marks the difference. Your own edits move that baseline along, so only outside changes are marked. Revert is again a range edit.
- **An edit in progress.** A board edit that was being typed is moved onto the new text, or dropped with a warning when both touched the same lines.

## The vault index

Links, backlinks, completion, search and the graph share one index, built once and updated by a file watcher. `core/vault.mjs` resolves a link by the same order as Obsidian: exact path, then files near the note, then the shortest path.

## The agent server

`src/mcp` is started by the agent, not by VS Code, and works while no editor is open. Each tool computes a small edit, and `mcp/commit.mjs` is the one place that writes.

In approval mode that place writes a proposal to a private folder in your home directory and waits. The VS Code side shows the diff and writes your answer next to it. Before applying, the server checks that the file is still the one the diff was made for.

## Hostile vaults

People clone vaults and let agents read them, so a vault is treated as input from a stranger.

- Paths are resolved, symlinks included, and refused when they leave the vault.
- Text is escaped before it becomes HTML, and the page runs under a content security policy.
- Bases formulas are evaluated in a worker thread. A formula that takes longer than one second is stopped with its worker, and the rest of VS Code does not notice.
- Invisible characters are shown, because an agent reads them and a person does not.

[SECURITY.md](../SECURITY.md) has the full model.

## Tests

| Kind | What it checks |
|---|---|
| Unit tests | Every function in `core` and every agent tool |
| Byte-safety corpus (`test/corpus`) | Awkward files: nested fences, odd front matter, no final newline. Every edit is applied and everything outside it must stay identical |
| Property tests | Random boards and random sequences of moves. No card is lost, doubled or changed |
| Host tests | The extension against a stand-in for the VS Code API |
| Adversarial tests | Path escapes, symlinks, slow regular expressions and formulas that try to fill memory |

## Decisions

- **Range edits instead of a document model.** Most Markdown editors parse a file into a tree and print it back. That is easier to build on, but it reformats whatever the printer does not know. Gemd gives up that convenience to keep files intact.
- **JavaScript with checked JSDoc instead of TypeScript.** The code runs as written, stack traces match the source, and the compiler still checks it in CI.
- **A hand-written MCP server.** The protocol over stdio is small. The official SDK would have brought a web framework along.
- **A custom editor that has to be chosen.** Gemd does not take over every Markdown file after installation. It asks once per vault.
