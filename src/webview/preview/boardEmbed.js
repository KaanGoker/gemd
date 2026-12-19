// @ts-check
// A Kanban board inside a note (`![[Board]]`): compact lists and cards you can tick, add to and drag between lists.
// The text here is a copy of the board file; every edit is a kanban.mjs change sent to the host, which applies it to
// the board file. The note itself never changes. An outside change to the board file arrives as new text
// (`setBoardText`).
import * as K from '../../core/kanban.mjs';
import { toEdits, embedLanes } from '../../core/embed.mjs';
import { vscode, inline } from '../shared.js';
import { el } from '../board/dom.js';

/** @type {Map<string, string>} */
const texts = new Map();
/** @type {WeakMap<HTMLElement, string>} */
const drawn = new WeakMap();
let drag = null;

const bodies = name =>
  /** @type {HTMLElement[]} */ ([...document.querySelectorAll(`[data-embed="${CSS.escape(name)}"]`)]);

/**
 * Keep the board text of embed `name`; true when it differs from the text kept before.
 * @param {string} name
 * @param {string} t
 * @returns {boolean}
 */
export function setBoardText(name, t) {
  t = t.replace(/\r\n/g, '\n');
  if (texts.get(name) === t) return false;
  texts.set(name, t);
  return true;
}

function edit(name, changes) {
  if (!changes.length) return;
  const s = texts.get(name);
  vscode.postMessage({ type: 'boardEdit', name, changes: toEdits(s, changes) });
  texts.set(name, K.apply(s, changes));
  for (const b of bodies(name)) renderBoard(b, name, true);
}

function adder(body, name, lane, s, btn) {
  const box = el('textarea');
  box.rows = 2;
  box.placeholder = 'Card title, Enter to add, Esc to cancel';
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    const v = box.value.trim();
    if (ok && v) edit(name, K.addCard(texts.get(name), lane, v, s['new-card-insertion-method'] === 'prepend'));
    else renderBoard(body, name, true);
  };
  box.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') finish(false);
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      finish(true);
    }
  };
  box.onblur = () => finish(true);
  btn.replaceWith(box);
  box.focus();
}

function cardEl(name, card, lane, s, text) {
  const node = el('article', 'kb-card' + (card.checked ? ' done' : ''));
  node.draggable = true;
  node.ondragstart = e => {
    e.stopPropagation();
    drag = { name, card, text };
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', '');
    node.classList.add('dragging');
  };
  node.ondragend = () => {
    drag = null;
    node.classList.remove('dragging');
    document.querySelectorAll('.kb-over').forEach(o => o.classList.remove('kb-over'));
  };
  node.ondragover = e => {
    if (drag?.name === name) {
      e.preventDefault();
      e.stopPropagation();
      node.classList.add('kb-over');
    }
  };
  node.ondragleave = () => node.classList.remove('kb-over');
  node.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    drop(name, lane, card, s);
  };
  const row = el('div', 'kb-row');
  if (card.checked !== null && s['show-checkboxes'] !== false) {
    const box = el('input');
    box.type = 'checkbox';
    box.checked = card.checked;
    box.onclick = () => edit(name, K.toggle(texts.get(name), card.marker));
    row.append(box);
  }
  const body = el('div', 'kb-body');
  body.innerHTML = inline(card.text.replace(/\s\^[\w-]+$/, ''));
  row.append(body);
  node.append(row);
  if (card.subs.length) {
    const ul = el('ul');
    for (const sub of card.subs) {
      const li = el('li', sub.checked ? 'done' : '');
      if (sub.checked !== null) {
        const b = el('input');
        b.type = 'checkbox';
        b.checked = sub.checked;
        b.onclick = () => edit(name, K.toggle(texts.get(name), sub.marker));
        li.append(b);
      }
      const span = el('span');
      span.innerHTML = inline(sub.text);
      li.append(span);
      ul.append(li);
    }
    node.append(ul);
  }
  return node;
}

// Dropped on a card (before it) or on a list (at its end); only inside the same board text it was picked up from.
function drop(name, lane, before, s) {
  const d = drag;
  drag = null;
  if (!d || d.name !== name || texts.get(name) !== d.text) return;
  edit(name, K.moveCard(d.text, d.card, lane, before, (s['complete-lists'] || []).includes(lane.title)));
}

const path = l => (l.parent ? path(l.parent) + ' / ' : '') + l.title;

/**
 * Draw board `name` into `body`. A body with an open card input is left alone until the input ends (`force`).
 * @param {HTMLElement} body
 * @param {string} name
 * @param {boolean} [force=false]
 */
export function renderBoard(body, name, force = false) {
  const text = texts.get(name);
  if (text == null || (!force && drawn.get(body) === text)) return;
  if (!force && body.querySelector('textarea')) return;
  drawn.set(body, text);
  const s = K.settings(text),
    lanes = embedLanes(text);
  body.classList.remove('missing');
  body.classList.add('kb-embed');
  body.parentElement?.classList.add('kb-box');
  const title = body.previousElementSibling;
  if (title?.classList.contains('ne-title')) title.textContent = name.replace(/\.md$/i, '');
  const wrap = el('div', 'kb-lanes');
  if (!lanes.length) wrap.append(el('div', 'kb-empty', 'This board has no lists yet.'));
  for (const lane of lanes) {
    const col = el('section', 'kb-lane');
    const head = el('header');
    head.append(el('h4', null, path(lane)), el('small', null, String(lane.cards.length)));
    col.append(head);
    const list = el('div', 'kb-cards');
    for (const card of lane.cards) list.append(cardEl(name, card, lane, s, text));
    col.append(list);
    const add = el('button', 'kb-add', '+ Add a card');
    add.onclick = () => adder(body, name, lane, s, add);
    col.append(add);
    col.ondragover = e => {
      if (drag?.name === name) {
        e.preventDefault();
        col.classList.add('kb-over');
      }
    };
    col.ondragleave = e => {
      if (!col.contains(/** @type {Node | null} */ (e.relatedTarget))) col.classList.remove('kb-over');
    };
    col.ondrop = e => {
      e.preventDefault();
      col.classList.remove('kb-over');
      drop(name, lane, null, s);
    };
    wrap.append(col);
  }
  const keep = body.querySelector('.kb-lanes')?.scrollLeft || 0;
  body.replaceChildren(wrap);
  wrap.scrollLeft = keep;
  for (const c of s['tag-colors'] || [])
    for (const t of /** @type {NodeListOf<HTMLElement>} */ (body.querySelectorAll('.tag'))) {
      if (t.textContent === c.tagKey)
        Object.assign(t.style, { color: c.color || '', background: c.backgroundColor || '' });
    }
}
