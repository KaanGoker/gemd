// @ts-check
// A widget that replaces source text must not hide invisible characters from the reader. One rule for all of them:
// when the warning is on and the replaced text holds any, the widget steps aside and the source shows (with the red
// chips of the hidden text warning).
import { hasHidden } from './hidden.mjs';

/**
 * May a widget replace this text? False when the warning is on and the text contains hidden characters.
 * @param {string} text
 * @param {boolean} warn the `gemd.hiddenText.warn` setting
 * @returns {boolean}
 */
export const mayReplace = (text, warn) => !(warn && hasHidden(text));

export const HIDDEN_WHY = 'it contains hidden characters';
