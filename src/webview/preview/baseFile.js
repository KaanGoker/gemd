// @ts-check
// `![[File.base]]` and `![[File.base#View]]` inside a note: the base drawn in place through the same path as a
// ```base block. `view` names the view to open; the mount is replaced when the base file changes.
import { mountBase } from '../bases/mount.js';
import { mayReplace } from '../../core/hiddenGuard.mjs';
import { hiddenWarn } from '../hiddenView.js';

const mounts = new WeakMap();

/**
 * The view named in a link, `File.base#View`, or undefined.
 * @param {string} target
 * @returns {string | undefined}
 */
export const viewOf = target => {
  const i = target.indexOf('#');
  return i < 0 ? undefined : target.slice(i + 1).trim() || undefined;
};

/**
 * @param {HTMLElement} body
 * @param {string} source the text of the .base file
 * @param {string | undefined} view
 */
export function drawBaseFile(body, source, view) {
  dropBaseFile(body);
  body.className = 'ne-body bs-body';
  if (!mayReplace(source, hiddenWarn())) {
    body.textContent = 'Not drawn: the base file contains hidden characters. Open the file to see them.';
    body.classList.add('missing');
    return;
  }
  mounts.set(body, mountBase(body, source, view));
}

/** @param {HTMLElement} body */
export function dropBaseFile(body) {
  mounts.get(body)?.destroy();
  mounts.delete(body);
}
