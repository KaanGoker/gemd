// @ts-check
// Reading and saving a note for the edit tools.
import * as K from '../core/kanban.mjs';
import { Doc } from '../core/doc.mjs';
import { readFileSync, statSync } from 'node:fs';
import { fail, findNote } from './files.mjs';
import { commit } from './commit.mjs';

export { Doc };

/**
 * @param {unknown} s
 * @returns {string}
 */
export const norm = s => String(s ?? '').replace(/\r\n?/g, '\n');

const BOARD_HINT = 'Use read_board, add_card, move_card, set_card_done, set_card_date or add_subtask for boards.';

/**
 * @param {string} abs
 * @returns {string}
 */
export const readRaw = abs => readFileSync(abs, 'utf8');

/**
 * @param {string} abs
 * @returns {boolean}
 */
export const isFile = abs => {
  try {
    return statSync(abs).isFile();
  } catch {
    return false;
  }
};

/**
 * @param {string} abs
 * @returns {boolean}
 */
export const isDir = abs => {
  try {
    return statSync(abs).isDirectory();
  } catch {
    return false;
  }
};

/**
 * Open a note for a text edit; boards are refused unless `board` is true.
 * @param {string} root
 * @param {unknown} ref
 * @param {boolean} [board=false]
 * @returns {NoteRef & { doc: Doc }}
 */
export function open(root, ref, board = false) {
  const n = findNote(root, ref),
    raw = readRaw(n.abs),
    doc = new Doc(raw);
  if (!board && K.isKanban(doc.text))
    fail(`${n.path} is a Kanban board, its file is not edited as text. ${BOARD_HINT}`);
  return { ...n, doc };
}

/**
 * @param {NoteRef & { doc: Doc }} n
 * @param {Change[]} changes
 * @returns {boolean}
 */
export const save = (n, changes) => {
  const after = n.doc.apply(changes);
  commit([{ path: n.path, abs: n.abs, before: n.doc.raw, after }]);
  return after !== n.doc.raw;
};

/**
 * @param {string} s
 * @returns {string}
 */
export const plain = s =>
  s
    .replace(/[*_`=~[\]]/g, '')
    .trim()
    .toLowerCase();
