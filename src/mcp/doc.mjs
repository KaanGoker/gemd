// @ts-check
// Reading and saving a note for the edit tools.
import * as K from '../core/kanban.mjs';
import { readFileSync, statSync } from 'node:fs';
import { fail, findNote } from './files.mjs';
import { commit } from './commit.mjs';

// A note as the edits see it: `\n` text, offsets mapped back to the raw file (BOM, `\r\n`).
export class Doc {
  constructor(raw) {
    this.raw = raw;
    this.bom = raw.startsWith('\uFEFF') ? 1 : 0;
    const body = raw.slice(this.bom);
    this.text = body.replace(/\r\n/g, '\n');
    this.crs = [];
    for (let i = 0, n = 0; i < body.length; i++) if (body[i] === '\r' && body[i + 1] === '\n') this.crs.push(i - n++);
    this.eol = this.crs.length * 2 > (this.text.match(/\n/g) || []).length ? '\r\n' : '\n';
    this.ls = this.text === '' ? [] : this.text.split('\n');
    if (this.text.endsWith('\n')) this.ls.pop();
    this.starts = [];
    for (let p = 0, i = 0; i < this.ls.length; i++) {
      this.starts.push(p);
      p += this.ls[i].length + 1;
    }
  }
  at(n) {
    let lo = 0,
      hi = this.crs.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (this.crs[m] < n) lo = m + 1;
      else hi = m;
    }
    return n + this.bom + lo;
  }
  // The raw file with `changes` applied (new `\n` become the file's own line end).
  apply(changes) {
    return K.apply(
      this.raw,
      changes.map(c => ({ from: this.at(c.from), to: this.at(c.to), insert: c.insert.replace(/\n/g, this.eol) })),
    );
  }
  // Offset after line i's line break (the end of the text for a last line without one).
  next(i) {
    return Math.min(this.starts[i] + this.ls[i].length + 1, this.text.length);
  }
  hasBreak(i) {
    return this.starts[i] + this.ls[i].length < this.text.length;
  }
}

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
