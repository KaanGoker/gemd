# Byte-safety corpus

Small, tricky Markdown files for `test/corpus.test.mjs` and the board property tests. Every pure edit of Gemd is run on them and must change only the bytes it has to; where an edit has an inverse, the original bytes must come back. The files are LF only and are never converted on checkout (`.gitattributes`); VS Code writes a CRLF file's own line ends back, the pure edits work on `\n`.

Notes:

- `01-frontmatter.md`: YAML front matter with a comment, lists, a literal and a folded block holding `## ` and `- [ ]`, nested maps, a link in a property.
- `02-fences.md`: a four backtick fence around a three backtick fence, tilde fences, a short tilde inside a long one, a fence in a list item, an indented code block, inline code.
- `03-callouts.md`: callouts with titles, folded callouts, nested callouts, tasks in callouts, plain quotes.
- `04-tables-math.md`: tables with escaped pipes, a wikilink alias in a cell, alignment, empty cells; inline math, a display math block holding `## ` and `- [ ]`, plain dollar signs.
- `05-comments.md`: HTML comments and `%%` comments, inline and as blocks, holding headings, tasks and links; an HTML block.
- `06-links.md`: wikilinks with aliases, headings, block refs and folders, embeds, other case, names that only start the same, Markdown links with `%20` and paths, an external URL, two links on one line.
- `07-blockids.md`: block ids on paragraphs, list items, tasks, quotes and tables; two space hard breaks, trailing tabs and spaces.
- `08-no-final-newline.md`: a note whose last line has no line break.
- `09-unicode-rtl.md`: Turkish, Arabic and Hebrew text, emoji with joiners and skin tones, combining marks, no-break and zero width characters.
- `10-long-lines.md`: lines of thousands of characters: prose with a link, a URL, a 200 column table row, a task.
- `11-headings.md`: closing hashes, setext headings, `#tag` lines, seven hashes, indented headings and indented code, an empty heading.

Boards (Obsidian Kanban files):

- `20-board-basic.md`: dates, times, tags, a wikilink alias, a block id, a card without a checkbox, subtasks with tabs and spaces, `[X]`, a complete list, the `***` archive and the settings block.
- `21-board-nested.md`: lanes nested by heading level (`#`, `##`, `###`), empty sublanes, collapse flags.
- `22-board-fence-card.md`: cards holding fenced code with `## ` and `- [ ]` inside, an empty lane.
- `23-board-frontmatter.md`: board front matter with a YAML comment, a list and a block scalar.
- `24-board-quirks.md`: a card right under its heading, trailing blanks on a heading and on cards, unicode and RTL cards, a day list `DD/MM/YY`, a `%%` comment card, prepend insertion, no line break after the closing `%%`.
- `25-board-no-settings.md`: no settings block and no final line break: the last card ends the file.
- `26-board-big.md`: five lanes, deeper subtasks, an empty archive section.
