// @ts-check
// `![[Note]]` on its own line: the note shown in a box, with a small Markdown renderer for its text.
import { esc, follow, inline, vscode } from '../shared.js';
import { WidgetType } from '@codemirror/view';
import { markHidden } from '../hiddenView.js';
import { reading } from './reading.js';
import { renderBoard, setBoardText } from './boardEmbed.js';
import { drawBaseFile, dropBaseFile, viewOf } from './baseFile.js';

const embeds = new Map();

// A small Markdown renderer for embedded notes: headings, tasks, lists, quotes, code, paragraphs.
export function miniMarkdown(src) {
  let out = '',
    code = null;
  for (const l of src.split('\n')) {
    if (/^\s*(```|~~~)/.test(l)) {
      if (code === null) code = [];
      else {
        out += `<pre>${markHidden(esc(code.join('\n')))}</pre>`;
        code = null;
      }
      continue;
    }
    if (code) {
      code.push(l);
      continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(l),
      t = /^(\s*)[-*+]\s+\[([ xX])\]\s?(.*)$/.exec(l),
      li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(l),
      q = /^>\s?(.*)$/.exec(l);
    const pad = s => `style="padding-left:${s.replace(/\t/g, '  ').length / 2 + 0.2}em"`;
    if (h) out += `<div class="ne-h ne-h${h[1].length}">${inline(h[2])}</div>`;
    else if (t)
      out += `<div class="ne-li" ${pad(t[1])}><input type="checkbox" disabled${t[2] === ' ' ? '' : ' checked'}> ${inline(t[3])}</div>`;
    else if (li) out += `<div class="ne-li" ${pad(li[1])}>${/\d/.test(li[2]) ? li[2] : '•'} ${inline(li[3])}</div>`;
    else if (q) out += `<blockquote>${inline(q[1])}</blockquote>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  if (code) out += `<pre>${markHidden(esc(code.join('\n')))}</pre>`;
  return out;
}

// `![[Note]]` on its own line shows the note (or `#Heading`, `#^block`) in a box; the host sends the text.
export class NoteEmbed extends WidgetType {
  constructor(target, from) {
    super();
    this.target = target;
    this.from = from;
  }
  eq(o) {
    return o.target === this.target && o.from === this.from;
  }
  toDOM(v) {
    const box = document.createElement('div');
    box.className = 'cm-note-embed';
    const head = document.createElement('a');
    head.className = 'cm-wikilink ne-title';
    head.dataset.target = this.target;
    head.textContent = this.target.replace('#', ' > ');
    const body = document.createElement('div');
    body.className = 'ne-body';
    body.dataset.embed = this.target;
    box.append(head, body);
    fillEmbed(body, this.target);
    box.onmousedown = e => {
      const target = /** @type {Element} */ (e.target);
      const a = target.closest('[data-target],[data-href]');
      // A board in a note is live: its checkboxes, buttons and cards take the click themselves.
      if (!a && target.closest('.kb-embed')) return;
      e.preventDefault();
      if (a) return follow(a);
      if (reading(v.state)) return;
      v.dispatch({ selection: { anchor: this.from } });
      v.focus();
    };
    return box;
  }
  destroy(dom) {
    const b = dom.querySelector('.ne-body');
    if (b instanceof HTMLElement) dropBaseFile(b);
  }
  ignoreEvent() {
    return true;
  }
}

function fillEmbed(body, target) {
  if (!embeds.has(target)) {
    body.textContent = '…';
    vscode.postMessage({ type: 'embed', name: target });
    return;
  }
  const t = embeds.get(target);
  if (t?.board) return renderBoard(body, target);
  if (t?.base) return drawBaseFile(body, t.base, viewOf(target));
  dropBaseFile(body);
  body.classList.toggle('missing', t == null);
  body.innerHTML = t == null ? `${esc(target)} not found` : miniMarkdown(t);
}

/**
 * Shortcut: a note embed shows the note as it was when this note opened; reopen the note to refresh it. A board embed
 * is live.
 * @param {string} name
 * @param {string | null} t the text, null when the note or the part is missing
 * @param {boolean} [board=false]
 * @param {boolean} [base=false]
 */
export function embedded(name, t, board = false, base = false) {
  if (base && t != null) embeds.set(name, { base: t });
  else if (board && t != null) {
    setBoardText(name, t);
    embeds.set(name, { board: true });
  } else embeds.set(name, t);
  for (const b of document.querySelectorAll(`[data-embed="${CSS.escape(name)}"]`)) fillEmbed(b, name);
}
