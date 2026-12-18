![Gemd: Markdown notes and boards, live as you type](cover/cover-2x1.png)

# Gemd

[![CI](https://github.com/KaanGoker/gemd/actions/workflows/ci.yml/badge.svg)](https://github.com/KaanGoker/gemd/actions/workflows/ci.yml)

Your Obsidian vault in Visual Studio Code. Write notes, follow links and move Kanban cards in one program instead of two.

![An agent adds a card and moves another from the terminal; the board in Gemd updates right away](docs/agent-demo.gif)

![A note with callouts, a table and math](docs/note.png)

I used Obsidian for notes and VS Code for code. Gemd opens the same Markdown files inside VS Code with an Obsidian-style live preview. It never converts or rewrites your vault, so Obsidian and Gemd can open the same files side by side.

## Features

- **Live preview.** Headings, bold, links and checkboxes render as you type. The line under the cursor shows its raw Markdown, like in Obsidian.
- **Wikilinks.** `[[Note]]`, `[[Note|alias]]` and `[[folder/Note]]` open the note; a link to a missing note offers to create it. Typing `[[` suggests every note in the workspace. `[[Note#Heading]]` scrolls to the heading, and renaming a file updates every link to it.
- **Callouts, tables and math.** `> [!tip]` callouts in their colors, GitHub tables as real tables, and KaTeX for `$inline$` and `$$block$$` math. Prices like `$5 and $10` stay text.
- **Images.** `![[image.png]]` and `![](path/image.png)` embeds, with `|300` widths. A pasted screenshot is saved next to the note as `Pasted image <date>.png` and linked at the cursor.
- **Embeds and highlights.** `![[Note]]` or `![[Note#Heading]]` shows that note or section in a box. `==text==` gets a highlight.
- **Folding and outline.** Hover a heading to get the arrow that folds its section, subheadings included. Folded sections stay closed the next time you open the note. The outline button shows the headings as a tree on the right: click one to jump to it, or fold its branches.
- **Backlinks with context.** Every backlink shows the line it sits in, and Unlinked mentions finds plain mentions of the note's title with a one-click Link it.
- **Search the whole vault.** One box over note titles, headings and board cards (`Ctrl+Alt+F`); picking a card opens the board at that card.
- **Graph view.** Your notes as dots joined by their links, with local graph, orphans switch, search highlight, drag, zoom and pan.
- **Kanban boards.** Files made by the Obsidian Kanban plugin open as boards: drag cards and lists, collapse lists, archive cards or whole lists, dates with `@{2026-10-23}`, a search box, and board, list, table and tasks views. Card and list menus follow the Obsidian plugin. Lists nest by heading level, so a `###` heading becomes a sublist inside the `##` list above it. Drop a list on the edge of another list to put it before or after that list, or on the middle to make it a sublist.
- **Boards inside notes.** Write `![[Project Board]]` in any note and the Kanban board shows up live, right there: tick, add and drag cards without leaving the note. The edits land in the board file.
- **Swim lanes by tag.** Split a board into rows by tag from the view menu; drag a card across rows to retag it.
- **Tasks view.** The eye menu shows a board as Google Tasks style lists: one box per list, sublists as sections that fold, circles to tick, a date box with a month grid and time, and completed tasks folded at the bottom. Sublists named `DD/MM/YY` work as days, so a task you give a date moves into that day.
- **Group by date.** In the tasks view, any box can show its tasks under Today, Tomorrow and After, with folding headings; it is off by default and never changes the file.
- **Obsidian habits.** `Ctrl+B`, `Ctrl+I`, `Ctrl+K` and `Ctrl+/` make bold, italic, a link and a comment. `Ctrl+E` switches between editing and reading. `Ctrl+L` turns a line into a task and ticks it. `Ctrl+N` makes a new note, and closing the last tab shows a New tab page with New note, New board and Go to file.
- **Go to Folder.** `Ctrl+Shift+O` (outside a text editor, where it stays Go to Symbol) finds any folder in the vault and shows it in the Explorer.
- **One text size.** `gemd.fontSize` sets notes, boards and the toolbar together.
- **Vault settings.** Links resolve the way Obsidian resolves them, in any case and with relative paths. New links, new notes, daily notes and templates follow your `.obsidian` settings: **Gemd: Open Today's Daily Note** and **Gemd: Insert Template** work like the core plugins.
- **See what the agent changed.** When Claude Code, Cursor or git edits an open note, the new and changed lines light up and changed board cards get a ring; the "N changes" list shows old against new text, reverts one change at a time and clears with Mark as seen.
- **Agents edit boards safely.** A built-in MCP server lets Claude Code, Cursor, Copilot and Codex search notes, follow backlinks and add, move or tick Kanban cards without breaking the file: only the card lines change.
- **Agent tools that cannot break a note.** The MCP server creates, appends, replaces one section, renames with links, edits properties, lists tasks and writes the daily note, each as a minimal byte edit.
- **Approve agent edits.** Optional: each agent write asks you first, with a diff, in VS Code.
- **Hidden text warning.** Invisible characters (zero width, bidi controls, Unicode tag text) show as red marks and in the Problems panel, so a note cannot hide an instruction that an AI agent reads and you do not. Scan the whole vault with "Gemd: Scan Vault for Hidden Text".
- **Never breaks a file.** Every edit is a minimal text range; a corpus of tricky notes and boards and random property tests check in CI on Linux, Windows and macOS that the bytes outside an edit never change.

![A Kanban board](docs/board.png)

![The card menu](docs/menu.png)

## Getting started

1. Install Gemd and open your vault folder in VS Code.
2. In a vault, Gemd asks once whether notes should open in Gemd. **Yes** sets this for the workspace only. In other folders, run **Gemd: Open Notes in This Folder with Gemd**, and for a single note use **Open in Gemd** in the editor title bar or the Explorer menu. To set it by hand:

   ```json
   "workbench.editorAssociations": { "*.md": "gemd.markdown" }
   ```

3. Undo, redo and `Ctrl+S` are VS Code's own, so a note behaves like any other file.

`Ctrl+N` and the New tab page are on only when the workspace has an `.obsidian` folder.

## What it does not do

- Obsidian plugins do not run here. Dataview queries, Canvas, Excalidraw and the graph view stay in Obsidian.
- Settings come from Gemd, except the link, new note, attachment, daily note and template settings in `.obsidian`, and the Kanban settings stored in each board file.

## Design

- **The file is the only state.** Every edit, from a typed letter to a card moved across the board, goes to VS Code as a change to a few lines. Nothing re-serializes the file, so front matter, spacing and line endings stay as Obsidian wrote them. The tests move every card of a real board out and back and check the file is identical byte for byte.
- **Outside changes win.** When Obsidian, Syncthing or git changes a file, the view updates. A board edit that is open at that moment is moved onto the new text, or dropped with a warning if both touched the same lines.
- **Small.** About 5,800 lines of plain JavaScript on CodeMirror 6, bundled with esbuild. No framework.

## Project structure

```
gemd/
├── src/
│   ├── extension.js   VS Code side: custom editor, links, backlinks, commands
│   ├── webview.js     webview entry: note or board, messages from VS Code
│   ├── preview.js     the note editor: live preview, tables, KaTeX math
│   ├── board.js       the Kanban board, its menus, toolbar and swim lanes
│   ├── swim.mjs       swim lanes by tag: rows, retag, drops
│   ├── embed.mjs      a board embedded in a note (view in embedboard.js)
│   ├── navigate.mjs   backlink context, unlinked mentions, vault search, graph data
│   ├── navHost.js     Search Vault and the graph panel (canvas in graphview.js, forces in graphsim.mjs)
│   ├── reveal.js      scroll a note to a line or a board to a card
│   ├── shared.js      note text, inline Markdown, links
│   ├── kanban.mjs     Obsidian Kanban parsing and line-level edits
│   ├── links.mjs      headings, sections and fenced code in a note
│   ├── vault.mjs      Obsidian link resolution, new notes, daily notes, templates
│   ├── hidden.mjs     hidden character scanner (marks in hiddenView.js, Problems in hiddenHost.js)
│   ├── changes.mjs    outside changes as hunks (marks and list in review.js)
│   ├── mcp*.mjs       the MCP server, bundled as dist/mcp.js (writes in mcp-edit.mjs, approval in mcp-commit.mjs)
│   └── approveHost.js approval mode: the Approve, Reject and diff in VS Code
├── media/             styles and icon
├── test/              node:test suites, the byte-safety corpus and property tests
└── docs/              screenshots
```

## Development

```bash
npm install
npm test                      # GEMD_BOARD=path/to/board.md adds the lossless test on a real board
npm run package               # builds gemd-<version>.vsix
code --install-extension gemd-1.0.0.vsix
```

## License

MIT.

Obsidian and Visual Studio Code are trademarks of their owners. Gemd is an independent project and is not affiliated with or endorsed by Obsidian or Microsoft.
