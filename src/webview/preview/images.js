// @ts-check
// Embedded images: the widget, and the sources the host answers with.
import { WidgetType } from '@codemirror/view';
import { vscode } from '../shared.js';

const images = new Map(),
  requested = new Set();

export class Img extends WidgetType {
  constructor(name, width) {
    super();
    this.name = name;
    this.width = width;
  }
  eq(o) {
    return o.name === this.name && o.width === this.width;
  }
  toDOM() {
    const img = document.createElement('img');
    img.className = 'cm-embed';
    img.dataset.name = this.name;
    if (this.width) img.style.width = this.width + 'px';
    img.alt = img.title = this.name;
    if (images.get(this.name)) img.src = images.get(this.name);
    else if (images.has(this.name)) img.classList.add('missing');
    else if (!requested.has(this.name)) {
      requested.add(this.name);
      vscode.postMessage({ type: 'resolve', name: this.name });
    }
    return img;
  }
}

/**
 * @param {string} name
 * @param {string} src the address the webview loads it from, '' when the file is missing
 */
export function imageResolved(name, src) {
  images.set(name, src);
  for (const img of /** @type {NodeListOf<HTMLImageElement>} */ (
    document.querySelectorAll(`img[data-name="${CSS.escape(name)}"]`)
  )) {
    if (src) {
      img.src = src;
      img.classList.remove('missing');
    } else img.classList.add('missing');
  }
}
