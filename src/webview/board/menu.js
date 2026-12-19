// @ts-check
// The popup menu of cards, lists and the view button, with sub menus and a confirm click for danger items.
import { el, icon } from './dom.js';
import { esc } from '../shared.js';

/** @type {HTMLElement | null} */
let menuEl = null;

export function closeMenu() {
  menuEl?.remove();
  menuEl = null;
}

/**
 * A popup menu at (x, y); a sub menu goes inside its `parent`.
 * @param {number} x
 * @param {number} y
 * @param {MenuItem[]} items
 * @param {HTMLElement | null} [parent=null]
 */
export function menu(x, y, items, parent = null) {
  if (!parent) closeMenu();
  const box = el('div', 'menu');
  for (const it of items) {
    if (it === '-') {
      box.append(el('hr'));
      continue;
    }
    const [ic, label, act] = it,
      b = el('button');
    b.innerHTML = icon(ic) + `<span>${esc(label.replace(/^!/, ''))}</span>` + (Array.isArray(act) ? icon('right') : '');
    if (Array.isArray(act)) {
      b.classList.add('has-sub');
      const openSub = () => {
        box.querySelector('.menu')?.remove();
        const r = b.getBoundingClientRect();
        menu(r.right - 4, r.top - 4, act, box);
      };
      b.onmouseenter = openSub;
      b.onclick = e => {
        e.stopPropagation();
        openSub();
      };
    } else {
      b.onmouseenter = () => box.querySelector('.menu')?.remove();
      b.onclick = e => {
        e.stopPropagation();
        if (label.startsWith('!') && !b.dataset.sure) {
          b.dataset.sure = '1';
          b.querySelector('span').textContent = 'Click again to confirm';
          b.classList.add('danger');
          return;
        }
        closeMenu();
        act();
      };
    }
    box.append(b);
  }
  if (parent) parent.append(box);
  else {
    menuEl = box;
    document.body.append(box);
  }
  const r = box.getBoundingClientRect();
  box.style.left =
    (x + r.width > innerWidth - 8 && parent
      ? x - r.width - parent.getBoundingClientRect().width + 8
      : Math.min(x, innerWidth - r.width - 8)) + 'px';
  box.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}

addEventListener('mousedown', e => {
  if (menuEl && !menuEl.contains(/** @type {Node} */ (e.target))) closeMenu();
});

addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMenu();
});
