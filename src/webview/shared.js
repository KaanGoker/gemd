// @ts-check
// What the preview and the board share: the host connection, the note text, inline Markdown, links.
import { TAG } from '../core/kanban.mjs';
import { MD_LINK, WIKI_LINK } from '../core/links.mjs';
import { markHidden } from './hiddenView.js';

export const vscode = acquireVsCodeApi();
export const root = document.getElementById('root');

// The note text, always with \n; edits go out as line/character positions so CRLF files stay CRLF on the VS Code side.
export let text = '';
/**
 * @param {string} t
 */
export const setText = t => {
  text = t;
};
export const note = { title: '' };

/**
 * @param {string} target
 */
export const open = target => vscode.postMessage({ type: 'open', target });
/**
 * Follow a rendered link: `data-target` is a wikilink, `data-href` a Markdown link.
 * @param {Element} a
 */
export const follow = a => {
  const { target, href } = /** @type {HTMLElement} */ (a).dataset;
  if (target) open(target);
  else vscode.postMessage({ type: 'external', href });
};

/**
 * Inline Markdown for table cells and cards: escaped first, so file text never becomes HTML.
 * @param {string} s
 * @returns {string}
 */
export const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * @returns {string}
 */
export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
/**
 * @param {string} s
 * @returns {string}
 */
export function inline(s) {
  return markHidden(
    esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<s>$1</s>')
      .replace(/==([^=]+)==/g, '<mark>$1</mark>')
      .replace(WIKI_LINK, (_, bang, t, a) => `${bang}<a data-target="${t}">${a || t}</a>`)
      .replace(MD_LINK, '<a data-href="$2">$1</a>')
      .replace(/@@\{(\d{1,2}:\d{2})\}/g, '<span class="time">$1</span>')
      .replace(
        /@\{(\d{4}-\d{2}-\d{2})\}/g,
        (_, d) => `<span class="date ${d < today() ? 'past' : d === today() ? 'now' : ''}">${d}</span>`,
      )
      .replace(TAG, '$1<span class="tag">$2</span>'),
  );
}
