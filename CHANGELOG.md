# Changelog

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
