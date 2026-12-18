# Changelog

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
