// @ts-check
// The Content Security Policy of every Gemd webview: nothing loads unless it is listed, and only the one script tag
// that carries the page's random nonce runs. A script file that sits in a vault can never run, even if a note managed
// to bring a script tag into the page.
const { randomBytes } = require('crypto');
const vscode = require('vscode');

/**
 * @returns {string}
 */
const makeNonce = () => randomBytes(18).toString('base64');

/**
 * @param {string} nonce
 * @param {{ img?: string, style?: string, font?: string }} [allow] sources next to the script
 * @returns {string}
 */
const policy = (nonce, { img, style = '', font } = {}) =>
  [
    "default-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src ${style} 'unsafe-inline'`.replace('  ', ' '),
    ...(img ? [`img-src ${img}`] : []),
    ...(font ? [`font-src ${font}`] : []),
  ].join('; ');

/**
 * A web image tells its server that the note was opened. In a folder the user does not trust (Restricted Mode) only
 * the images of the vault itself load.
 * @returns {string}
 */
const remoteImages = () => (vscode.workspace.isTrusted === false ? '' : ' https:');

/**
 * What a webview may read from the extension: its own scripts and styles.
 * @param {import("vscode").Uri} ext
 * @returns {import("vscode").Uri[]}
 */
const ownFiles = ext => [vscode.Uri.joinPath(ext, 'dist'), vscode.Uri.joinPath(ext, 'media')];

module.exports = { makeNonce, ownFiles, policy, remoteImages };
