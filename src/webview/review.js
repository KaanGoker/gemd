// @ts-check
// What changed on disk since the user last saw the note (an agent, git, another editor): changed lines are tinted,
// changed board cards get a ring, and the toolbar badge lists each hunk with a Revert button and "Mark as seen".
// The baseline is the text when the note opened or was marked as seen; the user's own edits in Gemd move it along.
import { Annotation, StateEffect } from '@codemirror/state';
import { ViewPlugin, Decoration, EditorView } from '@codemirror/view';
import { diff, kind, revertHunk, carry, changedCards } from '../core/changes.mjs';
import { apply, diffRange } from '../core/kanban.mjs';
import { text } from './shared.js';

// On an editor transaction: true for a change from outside or a Revert, so the baseline stays where it is.
export const Outside = Annotation.define();
const redraw = StateEffect.define();

let base = null,
  hunks = [],
  view = null,
  open = false,
  hooks = {},
  cards = null;

/**
 * @param {string} t
 */
export function startReview(t) {
  base = t;
  cards = null;
}
/**
 * The board's way to edit without moving the baseline, and to redraw after "Mark as seen".
 * @param {{ edit: (changes: Change[]) => void, showBoard: () => void }} h
 */
export const reviewHooks = h => {
  hooks = h;
};
/**
 * @param {import("@codemirror/view").EditorView | null} v
 * @param {string} [t=text]
 */
export function setReviewView(v, t = text) {
  view = v;
  if (!v) refresh(t);
}

/**
 * Own edits on the board (on `prev`) and own undo or redo from VS Code.
 * @param {string} prev
 * @param {Change[]} changes
 */
export function ownEdit(prev, changes) {
  if (base == null) return;
  base = carry(base, prev, changes);
  if (!view) refresh(apply(prev, changes));
}
/**
 * @param {string} prev
 * @param {string} next
 */
export function ownText(prev, next) {
  if (base != null && prev !== next) base = carry(base, prev, [diffRange(prev, next)]);
}

/**
 * Whether a board card is new or changed since the baseline, as card starts in `t`.
 * @param {string} t
 * @param {Card} card
 * @returns {boolean}
 */
export function cardChanged(t, card) {
  if (base == null) return false;
  if (!cards || cards.base !== base || cards.text !== t) cards = { base, text: t, set: changedCards(base, t) };
  return cards.set.has(card.start);
}

const deco = {
  add: Decoration.line({ class: 'cm-chg-add' }),
  change: Decoration.line({ class: 'cm-chg-mod' }),
  del: Decoration.line({ class: 'cm-chg-del' }),
  end: Decoration.line({ class: 'cm-chg-del-end' }),
};

function lines(doc) {
  const out = [];
  for (const h of hunks) {
    const k = kind(h);
    if (k === 'delete') {
      if (h.fromLine < doc.lines) out.push(deco.del.range(doc.line(h.fromLine + 1).from));
      else out.push(deco.end.range(doc.line(doc.lines).from));
    } else for (let i = h.fromLine; i < h.toLine; i++) out.push(deco[k].range(doc.line(i + 1).from));
  }
  return Decoration.set(out, true);
}

export const reviewExtension = ViewPlugin.fromClass(
  class {
    constructor(v) {
      this.decorations = this.build(v.state.doc);
    }
    update(u) {
      for (const tr of u.transactions)
        if (tr.docChanged && !tr.annotation(Outside) && base != null) {
          const changes = [];
          tr.changes.iterChanges((from, to, _a, _b, ins) => changes.push({ from, to, insert: ins.toString() }));
          base = carry(base, tr.startState.doc.toString(), changes);
        }
      if (u.docChanged || u.transactions.some(t => t.effects.some(e => e.is(redraw))))
        this.decorations = this.build(u.state.doc);
    }
    build(doc) {
      refresh(doc.toString());
      return lines(doc);
    }
  },
  { decorations: p => p.decorations },
);

// ---------- badge and list ----------
const el = (tag, cls, txt) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
};
let badge = null,
  panel = null;

function refresh(t) {
  hunks = base == null ? [] : diff(base, t);
  if (!badge) {
    badge = el('button', 'changes-badge');
    badge.title = 'Changed outside Gemd since you opened the note';
    badge.onclick = () => {
      open = !open;
      render();
    };
    document.getElementById('bar').prepend(badge);
  }
  render();
}

function markSeen() {
  base = view ? view.state.doc.toString() : text;
  open = false;
  if (view) view.dispatch({ effects: redraw.of(null) });
  else {
    refresh(text);
    hooks.showBoard?.();
  }
}

function revert(h) {
  const r = revertHunk(view ? view.state.doc.toString() : text, h);
  if (view) view.dispatch({ changes: r, annotations: Outside.of(true) });
  else hooks.edit?.([r]);
}

const MAX = 12;
function block(lines, cls) {
  const pre = el('pre', cls);
  pre.textContent =
    lines.slice(0, MAX).join('\n') + (lines.length > MAX ? `\n... ${lines.length - MAX} more lines` : '');
  return pre;
}

function render() {
  const n = hunks.length;
  badge.hidden = !n;
  badge.textContent = `${n} change${n === 1 ? '' : 's'}`;
  if (!n) open = false;
  badge.classList.toggle('on', open);
  if (!open) {
    panel?.remove();
    panel = null;
    return;
  }
  if (!panel) {
    panel = el('div', 'changes-panel');
    document.body.append(panel);
  }
  panel.innerHTML = '';
  const head = el('div', 'changes-head');
  const seen = el('button', 'seen', 'Mark as seen');
  seen.onclick = markSeen;
  head.append(el('span', '', 'Changed since you opened it'), seen);
  panel.append(head);
  for (const h of hunks) {
    const k = kind(h),
      item = el('div', 'hunk hunk-' + k);
    const top = el('div', 'hunk-top');
    const where = el(
      'a',
      'hunk-where',
      `${{ add: 'Added', change: 'Changed', delete: 'Removed' }[k]}, line ${h.fromLine + 1}`,
    );
    where.onclick = () => {
      if (!view) return;
      const pos = view.state.doc.line(Math.min(h.fromLine + 1, view.state.doc.lines)).from;
      view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    };
    const undo = el('button', 'revert', 'Revert');
    undo.title = k === 'add' ? 'Remove the added lines' : 'Put the old lines back';
    undo.onclick = () => revert(h);
    top.append(where, undo);
    item.append(top);
    if (h.oldLines.length) item.append(block(h.oldLines, 'old'));
    if (h.newLines.length) item.append(block(h.newLines, 'new'));
    panel.append(item);
  }
}
