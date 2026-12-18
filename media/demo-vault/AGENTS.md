# Agent rules for this vault

This folder is an Obsidian vault. A person reads it in Gemd or Obsidian while you edit it, so every change shows up live.

## Editing

- Change only the lines the task needs. Never rewrite a whole file to change a part of it.
- Keep the file's own spacing, front matter and line endings.
- Add new notes as plain Markdown files with a short, clear file name.

## Links

- Link notes with wikilinks: `[[Note]]`, `[[Note|alias]]`, `[[Note#Heading]]`.
- Never turn wikilinks into Markdown links, and never remove one unless asked.
- Links match file names with exact case. When you rename a note, update every link to it.

## Kanban boards

Files with `kanban-plugin: board` in their front matter are boards (see `Boards/`).

- Each list is a `## List` heading; each card is a `- [ ] card` line under it (`- [x]` when done).
- Dates go on the card as `@{YYYY-MM-DD}`, tags as `#tag`, links as `[[Note]]`.
- To add a card, insert one `- [ ] ...` line under the right heading. To move a card, cut its line and paste it under the other heading.
- Add cards rather than reformat. Do not reorder, rename or restyle lists you were not asked to touch.
- Never edit the `%% kanban:settings` block at the end of the file.
