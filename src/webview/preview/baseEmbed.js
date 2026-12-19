// @ts-check
// A ```base block in a note: the base drawn in place, the same table or cards as a .base page, live. Click beside it
// (the "Edit block" button) to see and change the block's text.
import { WidgetType } from '@codemirror/view';
import { mountBase } from '../bases/mount.js';

/**
 * The text of the ```base fence at doc positions `from`..`to`, or null when the block is not a base.
 * @param {import("@codemirror/state").Text} doc
 * @param {number} from
 * @param {number} to
 * @returns {string | null}
 */
export function baseSource(doc, from, to) {
  const first = doc.lineAt(from),
    last = doc.lineAt(to);
  if (!/^\s*(`{3,}|~{3,})\s*base\s*$/.test(first.text)) return null;
  const closed = last.number > first.number && /^\s*(`{3,}|~{3,})\s*$/.test(last.text);
  const lines = [];
  for (let n = first.number + 1; n <= last.number - (closed ? 1 : 0); n++) lines.push(doc.line(n).text);
  return lines.join('\n');
}

export class BaseBlock extends WidgetType {
  constructor(source, from) {
    super();
    this.source = source;
    this.from = from;
    this.mount = null;
  }
  eq(o) {
    return o.source === this.source && o.from === this.from;
  }
  toDOM(v) {
    const box = document.createElement('div');
    box.className = 'cm-note-embed cm-base-block';
    const body = document.createElement('div');
    body.className = 'bs-body';
    const edit = document.createElement('button');
    edit.className = 'bs-edit-block';
    edit.textContent = 'Edit block';
    edit.onmousedown = e => {
      e.preventDefault();
      v.dispatch({ selection: { anchor: this.from } });
      v.focus();
    };
    box.append(edit, body);
    this.mount = mountBase(body, this.source);
    return box;
  }
  destroy() {
    this.mount?.destroy();
  }
  ignoreEvent() {
    return true;
  }
}
