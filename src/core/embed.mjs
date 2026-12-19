// @ts-check
// A Kanban board shown inside a note (`![[Board]]`): the pure parts. The host reads the board file and sends its text;
// edits are made on that text with kanban.mjs and go back as line and character edits on the board file.
import { parse } from './kanban.mjs';

/**
 * The link of an embed that can be a board: no `#section`, no image; alias dropped. Else null.
 * @param {string} name
 * @returns {string}
 */
export function boardTarget(name) {
  const file = String(name).split('|')[0].trim();
  if (!file || file.includes('#') || /\.(png|jpe?g|gif|svg|webp|bmp|pdf|mp3|mp4|webm|wav|ogg|m4a)$/i.test(file))
    return null;
  return file;
}

/**
 * The board lanes of the text, archive left out.
 * @param {string} text
 * @returns {Lane[]}
 */
export const embedLanes = text => parse(text).filter(l => !l.archive);

const lineCh = (s, off) => {
  const before = s.slice(0, off);
  return { line: before.split('\n').length - 1, ch: off - (before.lastIndexOf('\n') + 1) };
};
/**
 * Offset changes on `s` as the host's edits: line/character ranges, all against the text before the edit.
 * @param {string} s
 * @param {Change[]} changes
 * @returns {LineChange[]}
 */
export const toEdits = (s, changes) =>
  changes.map(c => ({ from: lineCh(s, c.from), to: lineCh(s, c.to), insert: c.insert }));
