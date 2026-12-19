// @ts-check
// The vault tools the server lists: names, descriptions, input schemas and the function behind each.
import { backlinks, readNote, searchNotes } from './notes.mjs';
import { addCard, listBoards, moveCard, readBoard, setCardDone } from './boards.mjs';

/**
 * @param {string} description
 * @returns {{ type: string; description: string; }}
 */
export const str = description => ({ type: 'string', description });

export const BOARD = str('The board note: vault path like "Boards/Project Board.md", or its name.');

export const CARD = {
  card: str('The card by its text: exact, any case, or a unique part of it.'),
  card_index: {
    type: 'integer',
    minimum: 0,
    description: 'Or the card by its index (from 0) in list, as read_board shows it.',
  },
};

export const RO = { readOnlyHint: true, openWorldHint: false };

// Tools that only add text.
export const RW = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
// Tools that change or replace what is there; a client may ask the person before it runs one.
export const CHANGES = { ...RW, destructiveHint: true };

/**
 * The tool list: name, schema, annotations and handler, in the order tools/list returns them.
 * @type {Tool[]}
 */
export const TOOLS = [
  {
    name: 'search_notes',
    title: 'Search notes',
    annotations: RO,
    run: searchNotes,
    description:
      'Find notes in the vault by words in their file name or text. Every word must appear (any case). Returns path, line (1-based, null for a file-name match) and the matching line.',
    inputSchema: {
      type: 'object',
      properties: {
        query: str('Words to find.'),
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Most results to return, default 20.' },
        folder: str('Only search under this vault folder.'),
      },
      required: ['query'],
    },
  },
  {
    name: 'read_note',
    title: 'Read a note',
    annotations: RO,
    run: readNote,
    description:
      'Read a note as Markdown. path is a vault path ("Notes/Plan.md") or an Obsidian name ("Plan"). heading returns only that section, up to the next heading of the same or higher level; "^id" returns one block.',
    inputSchema: {
      type: 'object',
      properties: {
        path: str('Vault path or note name.'),
        heading: str('Optional heading text (without #) or ^block-id.'),
      },
      required: ['path'],
    },
  },
  {
    name: 'backlinks',
    title: 'Backlinks',
    annotations: RO,
    run: backlinks,
    description:
      'List the notes that link to a note ([[wikilinks]], ![[embeds]] and Markdown links), with the line number and text of each link.',
    inputSchema: {
      type: 'object',
      properties: { path: str('Vault path or note name of the linked note.') },
      required: ['path'],
    },
  },
  {
    name: 'list_boards',
    title: 'List Kanban boards',
    annotations: RO,
    run: listBoards,
    description:
      'List the Obsidian Kanban boards in the vault (notes with kanban-plugin in their front matter), with their counts of lists, cards and open cards.',
    inputSchema: { type: 'object', additionalProperties: false },
  },
  {
    name: 'read_board',
    title: 'Read a Kanban board',
    annotations: RO,
    run: readBoard,
    description:
      'Read a Kanban board: its lists in order (index, title, path for nested lists, archive) and their cards (index from 0, text, done, date, time, tags, subtasks). Use the list titles and card indexes in add_card, move_card and set_card_done.',
    inputSchema: { type: 'object', properties: { board: BOARD }, required: ['board'] },
  },
  {
    name: 'add_card',
    title: 'Add a card',
    annotations: RW,
    run: addCard,
    description:
      'Add a card to a list of a Kanban board. Only one new line is written. Put a date in the text as @{YYYY-MM-DD}, tags as #tag, links as [[Note]].',
    inputSchema: {
      type: 'object',
      properties: {
        board: BOARD,
        list: str('List title, or "Parent / Child" when the title repeats.'),
        text: str('Card text, one line.'),
        position: {
          type: 'integer',
          minimum: 0,
          description:
            'Optional index in the list, from 0. Default: the end (the top when the board adds cards at the top).',
        },
      },
      required: ['board', 'list', 'text'],
    },
  },
  {
    name: 'move_card',
    title: 'Move a card',
    annotations: CHANGES,
    run: moveCard,
    description:
      'Move a card (with its subtasks) to another list or position on the same board. Only the card lines move. A list marked complete ticks the card.',
    inputSchema: {
      type: 'object',
      properties: {
        board: BOARD,
        ...CARD,
        list: str('Optional list the card is in now (needed with card_index).'),
        to_list: str('Target list title, or "Parent / Child".'),
        position: {
          type: 'integer',
          minimum: 0,
          description: 'Optional index in the target list, from 0. Default: the end.',
        },
      },
      required: ['board', 'to_list'],
    },
  },
  {
    name: 'set_card_done',
    title: 'Tick or untick a card or subtask',
    annotations: { ...CHANGES, idempotentHint: true },
    run: setCardDone,
    description:
      'Mark a card, or one subtask under it, done ([x]) or not done ([ ]). Only the checkbox character changes.',
    inputSchema: {
      type: 'object',
      properties: {
        board: BOARD,
        ...CARD,
        list: str('Optional list the card is in (needed with card_index).'),
        subtask: str('Optional text of a subtask under the card: ticks that line and leaves the card as it is.'),
        done: { type: 'boolean', description: 'true to tick, false to untick.' },
      },
      required: ['board', 'done'],
    },
  },
];
