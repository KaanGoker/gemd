// @ts-check
// Reading and saving a note for the edit tools.
import * as K from '../core/kanban.mjs';
import { Doc } from '../core/doc.mjs';
import { readFileSync, statSync } from 'node:fs';
import { fail, findNote } from './files.mjs';
import { commit } from './commit.mjs';

export { Doc };

/**
 * @param {any} s
 * @returns {string}
 */
export const norm = s => String(s ?? '').replace(/\r\n?/g, '\n');

const BOARD_HINT = 'Use read_board, add_card, move_card, set_card_done, set_card_date or add_subtask for boards.';

/**
 * @param {any} abs
 * @returns {string}
 */
export const readRaw = abs => readFileSync(abs, 'utf8');

/**
 * @param {any} abs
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
 * @param {any} abs
 * @returns {boolean}
 */
export const isDir = abs => {
  try {
    return statSync(abs).isDirectory();
  } catch {
    return false;
  }
};

// Open a note for a text edit; boards are refused unless `board` is true.
/**
 * @param {string} root
 * @param {any} ref
 * @param {boolean} [board=false]
 * @returns {{ doc: Doc; path: any; abs: string; sub: any; }}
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
 * @param {any} n
 * @param {Change[]} changes
 * @returns {boolean}
 */
export const save = (n, changes) => {
  const after = n.doc.apply(changes);
  commit([{ path: n.path, abs: n.abs, before: n.doc.raw, after }]);
  return after !== n.doc.raw;
};

/**
 * @param {any} s
 * @returns {any}
 */
export const plain = s =>
  s
    .replace(/[*_`=~[\]]/g, '')
    .trim()
    .toLowerCase();
