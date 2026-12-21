# Gemd

[![CI](https://github.com/KaanGoker/gemd/actions/workflows/ci.yml/badge.svg)](https://github.com/KaanGoker/gemd/actions/workflows/ci.yml)
[![Version](https://img.shields.io/github/v/release/KaanGoker/gemd?label=version)](https://github.com/KaanGoker/gemd/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**Your Obsidian vault in VS Code and Cursor, with a review for every change an AI agent makes.**

Install: [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=kaangoker.gemd-notes) · [Open VSX](https://open-vsx.org/extension/kaangoker/gemd) (Cursor, VSCodium, Windsurf)

![An agent edits a note. Gemd marks the two changes, lists old against new text, and one click takes a change back.](docs/agent-review.gif)

I kept notes in Obsidian and code in VS Code, and then a coding agent started editing both. Gemd opens the same Markdown files in the editor the agent already works in, shows what it changed, and never rewrites a file to do it. Obsidian can stay open on the same vault.

## Features

### Work next to an AI agent

- **See what changed.** When Claude Code, Cursor or git edits an open note or board, the changed lines and cards are marked. The list shows old against new text and reverts one change at a time.
- **An MCP server for your vault.** 20 tools to search, read, write and rename notes, edit properties, list tasks and move Kanban cards. Each write changes only the lines it has to. Setup is one command, see [docs/MCP.md](docs/MCP.md).
- **Ask me first.** Turn on approval mode and every agent edit waits for your Approve or Reject, with a diff.
- **Leave a comment for it.** `Ctrl+Alt+M` opens a comment box in the note. It is plain Markdown, so any agent finds it with a search, and Obsidian and GitHub show it too.
- **Hidden text warning.** Invisible characters can carry an instruction that an agent reads and you do not. Gemd marks them in red, decodes the hidden words and can scan the whole vault.

### Write

- **Live preview.** Headings, links, tables, callouts, KaTeX math, Mermaid diagrams, footnotes and images render as you type. The line under the cursor shows its Markdown.
- **Properties.** Front matter shows as a small form. Changing a value edits that one line.
- **Daily notes and templates.** They follow the settings in your `.obsidian` folder, like the core plugins.
- **Familiar keys.** `Ctrl+B`, `Ctrl+I`, `Ctrl+K`, `Ctrl+E` for reading view, `Ctrl+L` for a task. Headings and callouts fold, and an outline sits on the right.

| Front matter as a form | Mermaid diagrams |
|---|---|
| ![Front matter as a form above the note](docs/note.png) | ![A flowchart and a sequence diagram drawn in a note](docs/mermaid.png) |

### Find your way

- **Links that resolve like Obsidian.** Any case, aliases, headings, blocks and relative paths. Renaming a note updates the links to it.
- **Backlinks with context.** Each one shows its line. Unlinked mentions turn into links with one click.
- **Search and graph.** `Ctrl+Alt+F` searches titles, headings and cards. The graph shows the whole vault or the notes around the open one.

![Graph view of a small vault](docs/graph.png)

### Plan

![A Kanban board](docs/board.png)

- **Kanban boards.** Opens the files of the Obsidian Kanban plugin: drag cards and lists, dates, tags, sublists, archive, search, and full keyboard control.
- **Four ways to see a board.** Board, table, list, or a tasks view with Today, Tomorrow and After. Swim lanes split a board by tag.
- **Boards inside notes.** `![[Project Board]]` puts the live board in a note. Ticks and drags land in the board file.
- **Bases.** Obsidian `.base` files open as a table or cards, and a cell edits the property in its note.

| Tasks view | A base as cards |
|---|---|
| ![Tasks grouped in lists, with dates](docs/tasks.png) | ![Book notes as cards with covers](docs/bases.png) |

![A Kanban board inside a note](docs/board-in-note.png)

## Getting started

1. Search for **Gemd** in the Extensions view of your editor and install it.
2. Open your vault folder. Gemd asks once whether its notes should open in Gemd and sets that for this workspace only.
3. Run **Gemd: What's New** for a tour in a demo vault, or **Gemd: Copy MCP Setup for Claude Code and Cursor** to connect an agent.

Any folder of Markdown files works, also without `.obsidian`: run **Gemd: Open Notes in This Folder with Gemd**.

| Setting | Default | What it does |
|---|---|---|
| `gemd.fontSize` | `16` | Text size of notes, boards and the toolbar |
| `gemd.hiddenText.warn` | `true` | Marks invisible characters and lists them in Problems |
| `gemd.mcp.approveWrites` | `false` | Agent edits from VS Code wait for your approval |

## What it does not do

- It does not run Obsidian plugins. Dataview queries, Canvas and Excalidraw stay in Obsidian.
- It does not collect anything. There is no telemetry and no account.

## Design

- **The file is the only state.** A typed letter and a dragged card both reach VS Code as a change to a few lines. Nothing parses a note and writes it back, so front matter, spacing and line endings stay as they were.
- **Checked byte by byte.** A corpus of awkward notes and boards, plus random edit sequences, checks on Linux, Windows and macOS that nothing outside an edit changes. That found three real bugs before they shipped.
- **The vault is untrusted input.** A cloned vault can be hostile, so paths stay inside the vault, text is escaped before it reaches the page, and Bases formulas run in a worker that is stopped after one second. More in [SECURITY.md](SECURITY.md).
- **Plain JavaScript.** CodeMirror 6 and esbuild, no framework, with types checked through JSDoc.

```
src/
├── host/      the extension side: editor, vault index, commands, approvals
├── webview/   what you see: preview, boards, bases, graph
├── core/      pure logic without VS Code, where most tests are
└── mcp/       the server agents talk to
test/          unit, property and byte-safety tests
docs/          architecture, MCP guide, screenshots
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how an edit travels from a key press to the file and why it is built this way. To build or change something, start with [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Third-party licenses are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Obsidian and Visual Studio Code are trademarks of their owners. Gemd is an independent project, not affiliated with or endorsed by Obsidian or Microsoft.
