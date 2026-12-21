# Changelog

## 2.2.4

- Windows: the MCP tools can edit existing notes and boards. Every such edit failed there.
- Open Today's Daily Note refuses a folder or template in a dot folder (such as `.claude`), also through a symlink, so the settings of a cloned vault cannot place a file there.
- Hidden characters are marked in the code blocks of embedded notes too.

## 2.2.3

- A callout without a title, such as an empty comment box, shows its type as the title again (`> [!comment]` reads Comment).
- README with pictures of the graph, diagrams, bases and the tasks view.

## 2.2.2

- Ctrl+Alt+M opens an empty comment box (`> [!comment]`) under the current line, for a note to a reader or an AI agent. It shows as a blue callout here and in Obsidian, and agents find it with a search.

## 2.2.1

- Tables in notes no longer break words in the middle: columns keep whole words and the table scrolls sideways when it is too wide.

## 2.2.0

- Properties form: the front matter of a note shows as a compact table at the top, with editors for text, numbers, checkboxes, dates and lists (chips). Edit in place, add or remove a property. Each edit changes one line of the YAML; comments and order stay. The source button shows the YAML. YAML the form cannot show, or YAML with hidden characters, stays as source, and a note counts any lines the form leaves out.
- Foldable callouts: `> [!note]-` starts closed and `> [!note]+` starts open, with an arrow on the title line. The state is only in your view. A closed callout whose hidden part holds hidden characters shows a warning mark.
- Footnotes: `[^1]` is a superscript link with a hover preview, definitions get a number and an arrow back, and clicking jumps both ways. Inline `^[text]` notes work too.
- Mermaid: a `mermaid` code block draws as a diagram in live preview and reading view, in strict mode and in your light or dark theme. The diagram library (about 2.5 MB) loads only when a note has such a block. A broken diagram shows its source and the error.
- Keyboard on boards: arrow keys move between cards and lists, Enter edits, Space ticks, Ctrl+arrows move the card, `n` adds a card, Delete asks first. Cards and lists have a focus ring and ARIA labels. Works in the board, swim lane and tasks views.
- Embeds: `![[File.base]]` and `![[File.base#View]]` draw a base inside a note. An embedded note updates live when the note changes, saved or not.
- Every widget that replaces text falls back to the source when that text holds hidden characters and the hidden text warning is on.
- The "What's new" tour is now "What's new in Gemd 2.2", with a step and a demo note for each new feature.
- Security review of the whole extension. Text from a vault can no longer put a command link in a notification, and notes built to be slow no longer freeze VS Code.
- Works in Restricted Mode with limits: no web images and no MCP server until you trust the folder.
- Agent approvals: the waiting edits are readable by your user only, the diff is always whole (an edit too large to show is refused), and a vault's settings cannot switch your approval off.
- MCP edits check the path again at the moment of writing, refuse files that are not UTF-8 text, and never replace a Kanban board whole.
- KaTeX 0.19.1.
- The MCP server tells an agent when a note or board it reads has hidden characters, keeps dot folders closed on every path, and marks the tools that replace text as such.
- Agent tools, after a test with real agents: `set_card_done` ticks subtasks, `set_property` keeps the comments of list items that stay, and `list_tasks` finds cards nested under a day list, reads `📅`, `[due:: ]` and `due` dates and says how many tasks have none.
- Renaming a note keeps a Markdown link that is written as a path a path, so it also works outside Obsidian.
- Rewritten README, with guides for the MCP server, the architecture and contributing.

## 2.1.0

- Bases: a `.base` file opens as a table or as cards, built live from the properties of your notes. Open it with Open in Gemd (Explorer menu or editor title); Open Notes with Gemd now also covers `*.base`.
- Filters (`and`, `or`, `not`, `file.hasTag`, `file.inFolder`, comparisons), formulas, display names, several views as tabs, sort, limit and group by, as the Obsidian Bases syntax defines them. Notes can be queried by file name, path, folder, tags, times, links and any front matter property.
- Click a column header to sort the view (only the view; the `.base` file is never rewritten). Click a property cell to edit it: Gemd changes that one front matter line in the note, byte for byte, and nothing else. Checkbox properties toggle in place.
- A `base` code block inside a note draws the same table or cards in live preview and reading view.
- Bases run in a worker thread with a time limit and size limits, so a `.base` file from an untrusted vault cannot freeze VS Code. Unknown functions are shown as unsupported, never as an error. Card covers come only from images in the vault; remote images are never loaded.
- The "What's new" tour is now "What's new in Gemd 2.1", with a Bases step and a Books demo (Books.base, five book notes, Reading List.md).

## 2.0.1

- Code reorganized into host, webview, core and mcp folders; type checking and lint in CI. No change in behavior.
- Graph view: a test now pins that the Local graph counter counts only the links between the notes shown.

## 2.0.0

- Boards inside notes: a Kanban board embedded with `![[Board]]` is a live board in live preview and reading view. Tick cards, add a card and drag cards between lists; every edit goes to the board file as a minimal change and the note never changes. Outside changes to the board file show up in the embed, and the header opens the board.
- Swim lanes: "Swim lanes by tag" in the board view menu splits the cards into one row per tag (first tag counts, untagged cards in "No tag"). Drag a card to another list to move it, to another row to change its first tag. Kept per board in the workspace, never in the file.
- Backlinks show the line where each link sits, with the link highlighted, grouped by note. Click to open the note at that line; a board opens at the card.
- New "Unlinked mentions" group in Backlinks: notes that say this note's title as plain text, each with a "Link it" button that turns that one mention into a link with a single small edit.
- New command Gemd: Search Vault (Ctrl+Alt+F): search over note titles, headings and Kanban cards as you type, then open the note at the heading or the board at the card. Queries of 1 to 4 letters match only as one piece or at word starts; longer ones are fuzzy.
- New command Gemd: Open Graph View: a graph of the vault with hover titles, click to open, drag, zoom and pan, a search box that highlights notes, a Local graph switch and an Orphans switch.
- The MCP server has 20 tools. New: create_note, append_to_note, replace_section, insert_after_line, replace_text, rename_note, get_properties, set_property, list_tasks, set_card_date, add_subtask, append_to_daily_note.
- Agent writes change only the bytes they need, keep line endings, and refuse non-Markdown paths, paths outside the vault and Kanban settings blocks. New files are created exclusively and never through a symlink out of the vault.
- rename_note updates every wikilink and Markdown link to the note across the vault, skipping code. set_property edits one front matter key and keeps the rest. list_tasks lists open tasks from notes and boards with their due dates.
- Optional approval mode: start the server with `--approve` or set `gemd.mcp.approveWrites`, and every agent write waits for Approve or Reject in VS Code, with Show diff. Off by default.
- The "What's new" tour is now "What's new in Gemd 2.0", with a step and a demo note for each new feature.

## 1.1.3

- Tasks view: hovering a task shows an Add a subtask button next to the date button, and every named section shows an Add a task button next to its name, so neither needs the menu.

## 1.1.2

- Tasks view: Sort by in a box's menu is now a view setting of that box: My order (the file order), Date: soonest first, Date: latest first, or Title A to Z. A check marks the current choice. The file is never changed.
- The sort covers every open task of the box, the tasks in its day lists too (a task's date is its own date, else its day list's day). Tasks without a date go last. Named sections sort inside themselves, and with Group by date on, the sort applies inside each date group.
- In a sorted box a task cannot be dropped between two others, because the sort decides its place. Dropping it on the box, a section name, a date heading or a side list row still moves it.
- Board view: Sort by now goes both ways: Date, oldest first or newest first, and Card text A to Z or Z to A. Cards without a date stay last.
- New "What's new in Gemd 1.1" tour, one step per change with a Try it page. It shows once after the update; command Gemd: What's New opens it any time.
- New command Gemd: Open Demo Vault opens a fresh copy of a sample vault in a new window, with a tasks board dated for today and tomorrow, a note with hidden text, daily note and template settings. Gemd: Simulate an Agent Edit changes a note and the board on disk inside the demo vault, to try the change marks without an agent.

## 1.1.1

- Ctrl+I on a word inside `**bold**` makes it `***bold italic***` like Obsidian, instead of dropping a star. Ctrl+B inside `*italic*` works the same way.
- The outline and `[[Note#Heading]]` links skip `## ` lines inside `$$` math blocks, `<!-- -->` comments and `%%` comments.
- Link updates after a rename leave links inside inline code (`` `[[Note]]` ``) alone.
- A date set on a card and then cleared gives the card line back byte for byte, trailing spaces included.
- A card moved to another list and back keeps a blank line below it on its own side.

## 1.1.0

- Hidden text warning: zero width characters, bidi controls, soft hyphens, tag characters and runs of variation selectors show as red marks in notes, reading view, tables and board cards. Hover a mark to see what it is. The file is not changed.
- Hidden tag text (ASCII hidden in Unicode tag characters) is decoded and shown, so a note cannot carry an instruction for an AI agent that you cannot read.
- Hidden characters in open notes are listed in the Problems panel. New command Gemd: Scan Vault for Hidden Text checks every note. New setting `gemd.hiddenText.warn` (default on) turns the marks and the Problems entries off.
- Lines changed on disk by an agent, git or another editor while a note is open are marked: added lines green, changed lines amber, removed lines a thin red line. Board cards added, changed or moved from outside get an amber ring.
- A "N changes" badge in the toolbar lists each outside change with the old and new text, a Revert button (undo with Ctrl+Z) and Mark as seen. Your own edits in Gemd, and their undo and redo, are never marked.
- MCP server for AI agents: Claude Code, Cursor, VS Code agent mode and Codex can search the vault, read a note or one section, list backlinks and read Kanban boards.
- Agents add, move and tick Kanban cards through the same tested edits as the board, so only the card lines change and the `%% kanban:settings` block is never rewritten. CRLF files and a BOM are kept. Paths outside the vault are refused, also through symlinks.
- VS Code finds the MCP server on its own (MCP: List Servers shows "Gemd vault"). New command Gemd: Copy MCP Setup for Claude Code and Cursor copies the `claude mcp add` line and opens the Cursor `mcp.json` snippet.
- Links resolve like Obsidian: names in any case, `.md` optional, relative `./` and `../` paths, full vault paths, links to images and PDFs. When several files share a name, Gemd picks the one Obsidian picks.
- One index of the vault's files, kept current by the file watcher, serves links, embeds and backlinks, so big vaults stay fast. Backlinks count a link only when it really points to the open note.
- Links Gemd writes (link completion, pasted images, link updates after a rename) follow `newLinkFormat` and `useMarkdownLinks` in `.obsidian/app.json`.
- Renaming or moving a file or folder rewrites only the link paths that no longer find it, each link in its own style; relative links inside a moved note are fixed too.
- New notes (Ctrl+N and clicks on links to missing notes) go where `newFileLocation` and `newFileFolderPath` say.
- New command Gemd: Open Today's Daily Note opens or creates today's note from `.obsidian/daily-notes.json` (folder, format, template).
- New command Gemd: Insert Template inserts a note from the template folder of `.obsidian/templates.json` at the cursor, with `{{title}}`, `{{date}}` and `{{time}}` filled in.
- Paths from links and `.obsidian` settings that would leave the vault are refused.
- Tasks view: new "Group by date" switch in a box's menu shows its open tasks under Today (overdue included), Tomorrow and After. Tasks without a date stay at the top, and empty groups are hidden.
- Each date heading folds with an arrow. The switch and the folds are saved per note in the workspace, never in the file.
- Drop a task on Today or Tomorrow to give it that date; a task in a week box moves to that day's list. Named sections group their own tasks under their own headings.
- Byte-safety corpus: 18 tricky Markdown files run through every pure edit; each edit must touch only its own bytes and its inverse must bring the file back.
- Property tests with fast-check: random boards and random card and lane moves never lose, double or change a card, and never touch the front matter or the settings block.
- CI on every push and pull request: tests and the vsix build on Linux, Windows and macOS.
- Fixed: a YAML comment or list in a board's front matter showed up as a lane with cards, and moving such a card took lines out of the front matter.
- Fixed: on a board whose file has no final line break, a card added, moved, duplicated or archived to the end of the file, or a list moved there, was glued onto the last line.
- Fixed: renaming a note no longer rewrites links inside fenced code blocks.
- Fixed: links to a heading now skip headings inside nested fences and find headings indented by up to three spaces.

## 1.0.8

- Typing `- ` turns the dash into a bullet right away, also on the line being edited.
- Nested lists indent wider, and the bullet changes per level: filled dot, hollow dot, square.
- In a vault, Gemd asks once whether notes should open in Gemd. Yes sets it for this workspace only; Never stops the question everywhere.
- New command Gemd: Open Notes in This Folder with Gemd does the same in any folder, also without `.obsidian`.
- Open in Gemd is also in the Explorer menu of `.md` files.
- A Get started walkthrough: open a vault, open notes with Gemd, open a Kanban board.
- Tasks view: after Add a task, Today, Tomorrow and Pick date appear under the new task for 5 seconds. Pick one to set the date; leave it and the task keeps no date.

## 1.0.7

- Tasks view (eye menu, View as tasks): a board shown as Google Tasks style lists. Each top list is one box with its sublists as sections. Circles complete a task, and completed tasks fold under Completed. The lists panel on the right shows or hides each list and folds to a thin strip.
- Sections fold with their arrow and show their open count when folded. Each section has the list menu (dots button or right-click). An empty section stays visible, and Add sublist opens the new one for its name.
- A date button on each task opens a date box with a month grid, a time field, Remove, Cancel and Done. It writes `@{date}` and `@@{time}`. Dates read Today, Tomorrow, Fri, Dec 4 or January 1, 2027.
- A sublist named `DD/MM/YY` is a day, and its tasks show that day. A new task goes into the box's own list with no day. Picking a date moves it into that day's list; Remove moves it back.
- Drag and drop: a task goes before another task, to the end of a section, onto another box or onto a list in the panel. Dragging a box title or a section name moves the list with its sublists.
- Card menu: Add a subtask.

## 1.0.6

- A dragged list goes before or after another list when you drop it near the edge (a blue line shows where), and becomes a sublist when you drop it in the middle.

## 1.0.5

- Obsidian hotkeys in notes: `Ctrl+B` bold, `Ctrl+I` italic, `Ctrl+K` link, `Ctrl+/` comment, `Ctrl+E` reading view.
- A pasted image is saved as `Pasted image <date>.png` (in the attachment folder set in `.obsidian/app.json`, else next to the note) and linked.
- Renaming a file updates the links to it in every note.
- `![[Note]]`, `![[Note#Heading]]` show that note or section; `[[Note#Heading]]` and `[[#Heading]]` scroll to the heading.
- `==highlight==` shows in notes.
- A list's Archive cards also takes the checked cards of its sublists; a collapsed list keeps its menu and drag handle.

## 1.0.4

- Board lists nest by heading level: `#` is a group, `##` a list, `###` a sublist inside it.
- Moving, deleting or archiving a list takes its sublists along; the list menu has Add sublist, Move into list and Move out of.
- A list's only card moved out and back keeps the blank lines where they were.

## 1.0.3

- Headings fold with the arrow on their left, like Obsidian, and stay folded when the note opens again.
- An outline on the right lists the headings as a tree; a click jumps to the heading.

## 1.0.2

- Edits save on their own, like Obsidian, so a file changed by another program (Syncthing, git, an AI agent) shows up at once.

## 1.0.1

- Gemd starts only in a workspace with an `.obsidian` folder; Markdown files still open in Gemd anywhere.
- The New tab icon is a PNG.
- License notices for the bundled open source packages in `THIRD_PARTY_NOTICES.md`.
- The README starts with the cover image.

## 1.0.0

- Live preview for Obsidian notes: wikilinks, callouts, image embeds, tables and KaTeX math.
- Backlinks panel.
- Obsidian Kanban boards with the plugin's card and list menus, archive, collapse, search, dates, and board, list and table views.
- `Ctrl+L` task toggle, `Ctrl+N` new note, a New tab page, and Go to Folder (`Ctrl+Shift+O`).
- One `gemd.fontSize` setting.
