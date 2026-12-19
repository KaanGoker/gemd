// @ts-check
// The board and list views: lists as columns, sublists inside their parent, the add-list button.
import * as K from '../../core/kanban.mjs';
import { el, icon, iconBtn } from './dom.js';
import { boardLanes, ddmmyy, isComplete } from './lanes.js';
import { edit } from './edit.js';
import { follow, text } from '../shared.js';
import { laneMenu } from './menus.js';
import { clearDrop, dropper } from './dragdrop.js';
import { editLane, inputIn } from './editors.js';
import { ui } from './state.js';
import { cardEl } from './card.js';

/**
 * @param {Lane} lane
 * @param {number} li index of the list among the board lists, -1 for the archive
 * @param {KanbanSettings} s
 * @param {boolean} collapsed
 * @param {Drag} drag
 * @returns {HTMLElement}
 */
function laneEl(lane, li, s, collapsed, drag) {
  const col = el('section', 'lane');
  col.dataset.start = String(lane.start);
  if (lane.archive) col.classList.add('archive');
  if (collapsed) col.classList.add('collapsed');
  if (lane.title === ddmmyy()) col.classList.add('today');
  if (isComplete(s, lane)) col.classList.add('complete');
  const head = el('header');
  const grip = el('span', 'grip');
  grip.innerHTML = icon('grip');
  const fold = iconBtn('chevron', collapsed ? 'Expand list' : 'Collapse list', 'fold');
  fold.onclick = () => {
    const n = boardLanes().length,
      cur = s['list-collapse'] || [];
    edit(
      K.setSetting(
        text,
        'list-collapse',
        Array.from({ length: n }, (_, i) => (i === li ? !collapsed : !!cur[i])),
      ),
    );
  };
  const title = el('h3', null, lane.archive ? 'Archive' : lane.title);
  const count = el('small', null, String(lane.cards.length));
  count.hidden = !!s['hide-card-count'];
  const more = iconBtn('dots', 'List menu', 'more');
  more.onclick = e => laneMenu(e, lane, li);
  grip.hidden = fold.hidden = more.hidden = lane.archive;
  head.append(grip, fold, title, count, more);
  if (!lane.archive) {
    head.draggable = true;
    head.ondragstart = e => {
      drag.v = { lane, li };
      e.dataTransfer.effectAllowed = 'move';
    };
    head.ondragend = clearDrop;
    head.oncontextmenu = e => {
      e.preventDefault();
      laneMenu(e, lane, li);
    };
    title.ondblclick = () => editLane(title, lane);
  }
  col.append(head);
  // A dragged list goes before or after this lane near its edges and inside it (last sublist) in the middle.
  const zone = e => {
    const r = col.getBoundingClientRect(),
      row = getComputedStyle(col.parentElement).flexDirection === 'row';
    const [p, a, size] = row ? [e.clientX, r.left, r.width] : [e.clientY, r.top, r.height];
    const edge = lane.level < 6 ? Math.min(24, size / 3) : size / 2;
    return p - a < edge ? 'before' : a + size - p <= edge ? 'after' : 'into';
  };
  // Sublanes sit inside their parent's box, so only the innermost lane under the pointer takes the drop.
  col.ondragover = e => {
    if (!drag.v) return;
    e.preventDefault();
    e.stopPropagation();
    drag.zone = drag.v.lane && !lane.archive ? zone(e) : 'into';
    clearDrop();
    col.classList.add(drag.zone === 'into' ? 'over' : 'drop-' + drag.zone);
  };
  col.ondragleave = e => {
    if (!col.contains(/** @type {Node | null} */ (e.relatedTarget))) col.classList.remove('over', 'drop-before', 'drop-after');
  };
  col.ondrop = e => {
    e.preventDefault();
    e.stopPropagation();
    clearDrop();
    drag.drop(lane, li, null);
  };
  if (ui.rename === li) {
    ui.rename = null;
    setTimeout(() => editLane(title, lane));
  }
  if (collapsed) return col;
  const list = el('div', 'cards');
  for (const card of lane.cards) list.append(cardEl(card, lane, li, s, drag));
  col.append(list);
  if (!lane.archive) {
    const add = el('button', 'add', '+ Add a card');
    add.onclick = () =>
      inputIn(add, '', 'Card title, Enter to add, Esc to cancel', v =>
        edit(K.addCard(text, lane, v, s['new-card-insertion-method'] === 'prepend')),
      );
    col.append(add);
  }
  return col;
}

/**
 * @param {Lane[]} all every list, the archive included
 * @param {Lane[]} lanes the lists of the board
 * @param {KanbanSettings} s
 * @returns {HTMLElement}
 */
export function boardView(all, lanes, s) {
  const board = el('div', 'board');
  if (s['lane-width']) board.style.setProperty('--lane', s['lane-width'] + 'px');
  const collapsed = s['list-collapse'] || [],
    drag = dropper(lanes, s);
  // Sublanes go inside their parent's box, after its own cards; a collapsed parent hides them.
  const render = (lane, li) => {
    const col = laneEl(lane, li, s, !!collapsed[li], drag);
    const kids = lanes.map((l, i) => /** @type {[Lane, number]} */ ([l, i])).filter(([l]) => l.parent === lane);
    if (kids.length && !collapsed[li]) {
      const sub = el('div', 'sublanes');
      for (const [l, i] of kids) sub.append(render(l, i));
      col.append(sub);
      col.classList.add('parent');
    }
    return col;
  };
  lanes.forEach((lane, li) => {
    if (!lane.parent) board.append(render(lane, li));
  });
  const arch = all.find(l => l.archive);
  if (ui.archive && arch) board.append(laneEl(arch, -1, s, false, drag));
  const add = el('button', 'add-lane', '+ Add a list');
  add.onclick = () =>
    inputIn(add, '', 'List name, Enter to add', v => edit(K.addLane(text, v.replace(/\s*\n\s*/g, ' '))), 1);
  board.append(add);
  board.onclick = e => {
    const a = /** @type {Element} */ (e.target).closest('a[data-target],a[data-href]');
    if (a) follow(a);
  };
  return board;
}
