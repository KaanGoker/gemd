// @ts-check
// The approvals folder holds note text and the person's yes or no, so on a shared machine it belongs to one user:
// folders 0700, files 0600, and nothing that another account made (or a symlink) is read or used.
// Windows has no such modes; there the folder sits in the user's profile, which other accounts cannot open.
import {
  chmodSync,
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname } from 'node:path';

const uid = () => process.getuid?.();
const MAX = 64 * 1024 * 1024;

// Take back the rights in `mask` that group or others have on our own folder.
// Returns why the folder cannot be trusted, or ''.
function own(dir, mask) {
  const st = lstatSync(dir);
  if (st.isSymbolicLink()) return `${dir} is a symlink`;
  if (!st.isDirectory()) return `${dir} is not a folder`;
  if (uid() === undefined) return '';
  if (st.uid !== uid()) return `${dir} belongs to another user`;
  if (st.mode & mask) chmodSync(dir, st.mode & 0o777 & ~mask);
  return '';
}

/**
 * Why `dir` is not a private folder of this user, or ''. Its parent must be ours too and closed to other writers,
 * or someone could swap the folder itself.
 * @param {string} dir
 * @returns {string}
 */
export function notPrivate(dir) {
  try {
    return own(dirname(dir), 0o022) || own(dir, 0o077);
  } catch (e) {
    return `${dir}: ${e.code || e.message}`;
  }
}

/**
 * @param {string} dir
 * @returns {string} why it cannot be used, or ''
 */
export function makePrivate(dir) {
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
  } catch (e) {
    return `${dir}: ${e.code || e.message}`;
  }
  return notPrivate(dir);
}

/**
 * The text of a regular file of this user, else null: no symlink, no pipe, no other owner, no huge file.
 * @param {string} file
 * @returns {string | null}
 */
export function readOwn(file) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0));
  } catch {
    return null;
  }
  try {
    const st = fstatSync(fd);
    if (!st.isFile() || st.size > MAX || (uid() !== undefined && st.uid !== uid())) return null;
    return readFileSync(fd, 'utf8');
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/**
 * A new file only this user can read; fails when anything, a symlink too, is already there.
 * @param {string} file
 * @param {string} text
 */
export const writeOwn = (file, text) => writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
