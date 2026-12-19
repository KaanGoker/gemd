// @ts-check
// The edit tools the server lists besides the read tools: names, schemas and the function behind each.
import { BOARD, CARD, CHANGES, RO, RW, TOOLS, str } from './tools.mjs';
import { appendToNote, createNote, insertAfterLine, renameNote, replaceSection, replaceText } from './noteEdits.mjs';
import { getProperties, setProperty } from './properties.mjs';
import { addSubtask, appendToDailyNote, listTasks, setCardDate } from './taskEdits.mjs';

// ---- tool list ----

const W = { ...RW };

const PATH = str('Vault path like "Notes/Plan.md", or an Obsidian note name.');

const HEADING = str('Heading text without #, e.g. "Goal". Write "## Goal" to pin the level when the text repeats.');

const SAFE = ' Writes only that part of the file; nothing else changes. Never edits Kanban boards as text.';

/** @type {Tool[]} */
export const EDIT_TOOLS = [
  {
    name: 'create_note',
    title: 'Create a note',
    annotations: CHANGES,
    run: createNote,
    description:
      'Create a new Markdown note, with its folders. Refuses when the note already exists (nothing is written) unless overwrite=true. Only .md paths inside the vault; a missing .md is added. A final line break is added when missing.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('New note path, e.g. "Projects/Plan.md" or "Plan".'),
        content: str('The whole text of the note. May be empty.'),
        overwrite: { type: 'boolean', description: 'true to replace an existing note whole (never a Kanban board). Default false.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'append_to_note',
    title: 'Append to a note',
    annotations: W,
    run: appendToNote,
    description:
      'Add text at the end of a note, or at the end of the section under heading (before the next heading of the same or higher level). A blank line is put between paragraphs; list items follow a list directly. Use this to add, never to change existing text.' +
      SAFE,
    inputSchema: {
      type: 'object',
      properties: { path: PATH, text: str('Markdown to add. A final line break is added.'), heading: HEADING },
      required: ['path', 'text'],
    },
  },
  {
    name: 'replace_section',
    title: 'Replace a section',
    annotations: { ...CHANGES, idempotentHint: true },
    run: replaceSection,
    description:
      'Replace everything under one heading (its text, including sub-headings, up to the next heading of the same or higher level) with new_body. The heading line and all other parts of the note stay byte for byte. Use for rewriting one section; read_note with heading first.' +
      SAFE,
    inputSchema: {
      type: 'object',
      properties: {
        path: PATH,
        heading: HEADING,
        new_body: str('New text under the heading, without the heading line. "" empties the section.'),
      },
      required: ['path', 'heading', 'new_body'],
    },
  },
  {
    name: 'insert_after_line',
    title: 'Insert after a line',
    annotations: W,
    run: insertAfterLine,
    description:
      'Insert new line(s) directly after the one line that contains anchor. anchor must match exactly one line, else the call fails and lists the lines; then use a longer anchor. For a change inside a line use replace_text.' +
      SAFE,
    inputSchema: {
      type: 'object',
      properties: {
        path: PATH,
        anchor: str('Text of one existing line (a part is enough, but it must be unique in the note).'),
        text: str('Line(s) to insert.'),
      },
      required: ['path', 'anchor', 'text'],
    },
  },
  {
    name: 'replace_text',
    title: 'Replace text in a note',
    annotations: { ...CHANGES, idempotentHint: false },
    run: replaceText,
    description:
      'Replace one exact piece of text (old_text, may span lines) with new_text. old_text must occur exactly once, else the call fails and says how many times and where. Use for small precise edits.' +
      SAFE,
    inputSchema: {
      type: 'object',
      properties: {
        path: PATH,
        old_text: str('Exact text now in the note.'),
        new_text: str('Text that replaces it; "" deletes it.'),
      },
      required: ['path', 'old_text', 'new_text'],
    },
  },
  {
    name: 'rename_note',
    title: 'Rename or move a note',
    annotations: CHANGES,
    run: renameNote,
    description:
      'Rename a note, or move it to another folder, and update every [[wikilink]] and Markdown link to it in the vault (links keep their heading, alias and style; code blocks and inline code are left alone). Refuses when the new path exists. new_path without a folder keeps the folder.',
    inputSchema: {
      type: 'object',
      properties: { path: PATH, new_path: str('New name ("Better title") or new vault path ("Archive/2026/Old.md").') },
      required: ['path', 'new_path'],
    },
  },
  {
    name: 'get_properties',
    title: 'Read properties',
    annotations: RO,
    run: getProperties,
    description:
      'Read the YAML front matter (properties) of a note as JSON: strings, numbers, booleans, null and lists. has_front_matter is false when there is none.',
    inputSchema: { type: 'object', properties: { path: PATH }, required: ['path'] },
  },
  {
    name: 'set_property',
    title: 'Set a property',
    annotations: { ...CHANGES, idempotentHint: true },
    run: setProperty,
    description:
      "Set one front matter key of a note (string, number, boolean, null or a list). Only that key's line(s) change: other keys, comments and their order stay. In a list, items that stay keep their line and comment, so pass the whole new list. Adds the key at the end, and a front matter block when the note has none. Does not delete keys.",
    inputSchema: {
      type: 'object',
      properties: {
        path: PATH,
        key: str('Property name, e.g. "status".'),
        value: {
          description: 'The value: string, number, boolean, null, or a list of strings or numbers.',
          type: ['string', 'number', 'boolean', 'null', 'array'],
          items: { type: ['string', 'number'] },
        },
      },
      required: ['path', 'key', 'value'],
    },
  },
  {
    name: 'list_tasks',
    title: 'List open tasks',
    annotations: RO,
    run: listTasks,
    description:
      'List open "- [ ]" tasks across the vault, in notes and on Kanban boards (archive lists are left out), soonest due first, undated last. due comes from the text (@{2026-12-18}, 📅 2026-12-18, [due:: 2026-12-18] or "due 2026-12-18"), else from a day heading like "### 18/12/26" above the task or its list. Filters: path (note or folder), tag, due_from and due_to (inclusive), include_done. With a date filter, undated_left_out counts the tasks without a date it could read; they may name a day in words.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Only this note or folder.'),
        tag: str('Only tasks with this tag, with or without #. A parent tag also matches its children.'),
        due_from: str('First due date, YYYY-MM-DD.'),
        due_to: str('Last due date, YYYY-MM-DD.'),
        include_done: { type: 'boolean', description: 'Also list ticked tasks. Default false.' },
        limit: { type: 'integer', minimum: 1, maximum: 1000, description: 'Default 200.' },
      },
    },
  },
  {
    name: 'set_card_date',
    title: 'Set or clear a card date',
    annotations: { ...CHANGES, idempotentHint: true },
    run: setCardDate,
    description:
      'Set the @{date} of a Kanban card, or clear it with date=null. Like the tasks view: a card in a day list ("18/12/26") or in a list holding day lists moves to the day list of its new date when one exists. The existing time is kept unless time is given. Only the card line (and its move) changes.',
    inputSchema: {
      type: 'object',
      properties: {
        board: BOARD,
        ...CARD,
        list: str('Optional list the card is in (needed with card_index).'),
        date: { type: ['string', 'null'], description: 'YYYY-MM-DD, or null to clear date and time.' },
        time: { type: ['string', 'null'], description: 'Optional HH:MM; null removes the time.' },
      },
      required: ['board', 'date'],
    },
  },
  {
    name: 'add_subtask',
    title: 'Add a subtask',
    annotations: W,
    run: addSubtask,
    description:
      'Add a "- [ ]" subtask under a Kanban card, indented like its other subtasks. Only one new line is written.',
    inputSchema: {
      type: 'object',
      properties: {
        board: BOARD,
        ...CARD,
        list: str('Optional list the card is in (needed with card_index).'),
        text: str('Subtask text, one line.'),
      },
      required: ['board', 'text'],
    },
  },
  {
    name: 'append_to_daily_note',
    title: 'Append to the daily note',
    annotations: W,
    run: appendToDailyNote,
    description:
      "Add text to the daily note of today or of date. The folder, name format and template come from the vault's .obsidian/daily-notes.json; the note is created from its template when missing. optional heading appends under that section. Never rewrites existing text.",
    inputSchema: {
      type: 'object',
      properties: {
        text: str('Markdown to add, e.g. "- [ ] call Anna".'),
        date: str('Optional day, YYYY-MM-DD. Default today.'),
        heading: HEADING,
      },
      required: ['text'],
    },
  },
];

/** @type {Tool[]} */
export const ALL_TOOLS = [...TOOLS, ...EDIT_TOOLS];
