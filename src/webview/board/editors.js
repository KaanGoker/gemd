// @ts-check
// In-place editors: card and list text, new cards, the plain date input, a note made from a card.
import * as K from '../../core/kanban.mjs';
import { el } from './dom.js';
import { ui } from './state.js';
import { edit, redraw } from './edit.js';
import { root, text, today, vscode } from '../shared.js';

/**
 * A textarea in place of `anchor`; Enter commits, Shift+Enter is a new line, Esc or an empty value cancels.
 * @param {HTMLElement} anchor
 * @param {string} value
 * @param {string} placeholder
 * @param {(value: string) => void} commit
 * @param {number} [rows=2]
 */
export function inputIn(anchor, value, placeholder, commit, rows = 2) {
  const box = el('textarea');
  box.rows = rows;
  box.value = value;
  box.placeholder = placeholder;
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    if (ok && box.value.trim() && box.value !== value) commit(box.value);
    else {
      box.replaceWith(anchor);
      if (ui.pending != null) redraw();
    }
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
  anchor.replaceWith(box);
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}

/**
 * @param {Card} card
 */
export function pickDate(card) {
  const d = el('input', 'datepick');
  d.type = 'date';
  d.value = K.dateOf(card.text) || today();
  document.body.append(d);
  d.onchange = () => {
    edit(K.setDate(text, card, d.value));
    d.remove();
  };
  d.onblur = () =>
    setTimeout(() => {
      if (!d.isConnected) return;
      d.remove();
      if (ui.pending != null) redraw();
    }, 300);
  try {
    d.showPicker();
  } catch {
    d.focus();
  }
}

/**
 * @param {Card} card
 */
export function noteFromCard(card) {
  const link = K.linkCard(text, card);
  if (!link) return;
  edit(link.changes);
  vscode.postMessage({ type: 'newNote', name: link.name });
}

/**
 * A new card at `pos` (an offset at a line start) inside `lane`, typed in place of the lane's add button.
 * @param {Lane} lane
 * @param {number} pos
 */
export function adder(lane, pos) {
  const btn = /** @type {HTMLElement | null} */ (root.querySelector(`.lane[data-start="${lane.start}"] .add`));
  if (btn) inputIn(btn, '', 'Card title, Enter to add, Esc to cancel', v => edit(K.insertCard(pos, v)));
}

/**
 * @param {HTMLElement} node the element the editor replaces
 * @param {Card} card
 */
export function editCard(node, card) {
  inputIn(node, K.cardSource(text, card), '', v => edit(K.editCard(text, card, v)), Math.max(2, card.subs.length + 2));
}

/**
 * Edit list: name plus Obsidian's "mark cards in this list as complete" switch.
 * @param {HTMLElement} title
 * @param {Lane} lane
 */
export function editLane(title, lane) {
  const done = K.settings(text)['complete-lists'] || [];
  const form = el('div', 'lane-edit');
  const name = el('input');
  name.value = lane.title;
  const label = el('label');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = done.includes(lane.title);
  label.append(box, ' Mark cards in this list as complete');
  let closed = false;
  const save = () => {
    if (closed) return;
    closed = true;
    const v = name.value.trim() || lane.title,
      list = done.filter(t => t !== lane.title);
    if (box.checked) list.push(v);
    const changes = [
      ...(v !== lane.title ? K.renameLane(text, lane, v) : []),
      ...(JSON.stringify(list) !== JSON.stringify(done) ? K.setSetting(text, 'complete-lists', list) : []),
    ];
    if (changes.length) edit(changes);
    else redraw();
  };
  name.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') save();
    if (e.key === 'Escape') {
      closed = true;
      redraw();
    }
  };
  form.addEventListener('focusout', () =>
    setTimeout(() => {
      if (!form.contains(document.activeElement)) save();
    }),
  );
  form.append(name, label);
  title.replaceWith(form);
  name.focus();
  name.select();
}
