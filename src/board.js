// Obsidian Kanban boards: lanes, cards, menus, drag and drop, list, table and tasks views, the toolbar.
// Every action turns into kanban.mjs edits on the current text; the board then redraws from the new text.
import * as K from './kanban.mjs';
import { GROUPS, groupByDate, plusDays } from './dategroups.mjs';
import { SORTS, sortTasks } from './tasksort.mjs';
import { swimGrid, retag, swimDrop } from './swim.mjs';
import { vscode, root, text, setText, note, follow, esc, inline, today } from './shared.js';
import { ownEdit, cardChanged } from './review.js';

// Board edits: send, then apply locally, because the host does not echo our own edits back.
// An outside change that arrived while a board edit was open waits in `pendingText`; the edit is rebased onto it.
let pendingText = null;
const lineCh = (s, off) => {
  const before = s.slice(0, off);
  return { line: before.split('\n').length - 1, ch: off - (before.lastIndexOf('\n') + 1) };
};
function sendOffsets(s, changes, own = true) {
  if (!changes.length) return;
  if (pendingText != null) {
    const moved = K.rebase(changes, s, pendingText);
    setText(s = pendingText);
    pendingText = null;
    if (!moved) { vscode.postMessage({ type: 'warn', text: 'The file changed while you were editing that spot, so this edit was not applied.' }); showBoard(); return; }
    changes = moved;
  }
  if (own) ownEdit(s, changes);
  vscode.postMessage({ type: 'edit', changes: changes.map(c => ({ from: lineCh(s, c.from), to: lineCh(s, c.to), insert: c.insert })) });
  setText(K.apply(s, changes));
  showBoard();
}
const edit = changes => sendOffsets(text, changes);
// An edit that is not the user's own typing (Revert of an outside change): the review baseline stays.
export const editText = changes => sendOffsets(text, changes, false);

// A change from outside; while a card, list name or date is being typed it waits, see sendOffsets.
export function updateBoard(next) {
  if (root.querySelector('textarea, .lane-edit') || document.querySelector('.datepick')) { pendingText = next; return; }
  setText(next);
  showBoard();
}

const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const boardLanes = () => K.parse(text).filter(l => !l.archive);
const lanePath = l => (l.parent ? lanePath(l.parent) + ' / ' : '') + l.title;
const isComplete = (s, lane) => (s['complete-lists'] || []).includes(lane.title);
const searchKey = card => [card.text, ...card.subs.map(x => x.text)].join(' ').toLowerCase();
const ddmmyy = () => { const [y, m, d] = today().split('-'); return `${d}/${m}/${y.slice(2)}`; };
let query = '', showArchive = false, renameNext = null, menuEl = null, swimOn = false;
// Swim lanes on or off for this board: kept by the host per board, never in the file.
export const setSwim = on => { swimOn = !!on; };

// Lucide-style line icons (ISC licence), 24x24 paths.
const ICONS = {
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  note: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6M9 15h6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  copy: '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  before: '<path d="M5 3h14"/><path d="m18 13-6-6-6 6"/><path d="M12 7v14"/>',
  after: '<path d="M12 17V3"/><path d="m6 11 6 6 6-6"/><path d="M19 21H5"/>',
  up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  down: '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  date: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/><path d="m9 16 2 2 4-4"/>',
  board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>',
  sort: '<path d="m3 16 4 4 4-4"/><path d="M7 20V4"/><path d="m21 8-4-4-4 4"/><path d="M17 4v16"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  listBefore: '<path d="M3 5v14"/><path d="M21 12H7"/><path d="m13 18-6-6 6-6"/>',
  listAfter: '<path d="M17 12H3"/><path d="m11 18 6-6-6-6"/><path d="M21 5v14"/>',
  plus: '<circle cx="12" cy="12" r="10"/><path d="M8 12h8M12 8v8"/>',
  text: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M16 13H8M16 17H8M10 9H8"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  dots: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  tasks: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  addTask: '<path d="M21 11a9 9 0 1 0-8 9"/><path d="m8 11 3 3 5-6"/><path d="M19 15v6M16 18h6"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  rows: '<rect x="3" y="3" width="18" height="7" rx="1.5"/><rect x="3" y="14" width="18" height="7" rx="1.5"/>',
  outline: '<path d="M21 12h-8M21 6H8M21 18h-8M3 6v4c0 1.1.9 2 2 2h3M3 10v6c0 1.1.9 2 2 2h3"/>',
};
const icon = name => `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
const iconBtn = (name, title, cls = 'icon-btn') => { const b = el('button', cls); b.innerHTML = icon(name); b.title = title; return b; };

function closeMenu() { menuEl?.remove(); menuEl = null; }
// items: [icon, label, fn] or [icon, label, [sub items]] or '-'; a label starting with '!' asks for a second click.
function menu(x, y, items, parent = null) {
  if (!parent) closeMenu();
  const box = el('div', 'menu');
  for (const it of items) {
    if (it === '-') { box.append(el('hr')); continue; }
    const [ic, label, act] = it, b = el('button');
    b.innerHTML = icon(ic) + `<span>${esc(label.replace(/^!/, ''))}</span>` + (Array.isArray(act) ? icon('right') : '');
    if (Array.isArray(act)) {
      b.classList.add('has-sub');
      const openSub = () => {
        box.querySelector('.menu')?.remove();
        const r = b.getBoundingClientRect();
        menu(r.right - 4, r.top - 4, act, box);
      };
      b.onmouseenter = openSub;
      b.onclick = e => { e.stopPropagation(); openSub(); };
    } else {
      b.onmouseenter = () => box.querySelector('.menu')?.remove();
      b.onclick = e => {
        e.stopPropagation();
        if (label.startsWith('!') && !b.dataset.sure) { b.dataset.sure = 1; b.querySelector('span').textContent = 'Click again to confirm'; b.classList.add('danger'); return; }
        closeMenu();
        act();
      };
    }
    box.append(b);
  }
  if (parent) parent.append(box); else { menuEl = box; document.body.append(box); }
  const r = box.getBoundingClientRect();
  box.style.left = (x + r.width > innerWidth - 8 && parent ? x - r.width - parent.getBoundingClientRect().width + 8 : Math.min(x, innerWidth - r.width - 8)) + 'px';
  box.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
addEventListener('mousedown', e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

// A textarea in place of `anchor`; Enter commits, Shift+Enter is a new line, Esc or an empty value cancels.
function inputIn(anchor, value, placeholder, commit, rows = 2) {
  const box = el('textarea');
  box.rows = rows;
  box.value = value;
  box.placeholder = placeholder;
  let done = false;
  const finish = ok => {
    if (done) return;
    done = true;
    if (ok && box.value.trim() && box.value !== value) commit(box.value);
    else { box.replaceWith(anchor); if (pendingText != null) showBoard(); }
  };
  box.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Escape') finish(false);
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
  };
  box.onblur = () => finish(true);
  anchor.replaceWith(box);
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
}

function pickDate(card) {
  const d = el('input', 'datepick');
  d.type = 'date';
  d.value = K.dateOf(card.text) || today();
  document.body.append(d);
  d.onchange = () => { edit(K.setDate(text, card, d.value)); d.remove(); };
  d.onblur = () => setTimeout(() => { if (!d.isConnected) return; d.remove(); if (pendingText != null) showBoard(); }, 300);
  try { d.showPicker(); } catch { d.focus(); }
}

function noteFromCard(card) {
  const link = K.linkCard(text, card);
  if (!link) return;
  edit(link.changes);
  vscode.postMessage({ type: 'newNote', name: link.name });
}

// A new card at `pos` (an offset at a line start) inside `lane`, typed in place of the lane's add button.
function adder(lane, pos) {
  const btn = root.querySelector(`.lane[data-start="${lane.start}"] .add`);
  if (btn) inputIn(btn, '', 'Card title, Enter to add, Esc to cancel', v => edit(K.insertCard(pos, v)));
}

function editCard(node, card) {
  inputIn(node, K.cardSource(text, card), '', v => edit(K.editCard(text, card, v)), Math.max(2, card.subs.length + 2));
}

function cardMenu(e, lane, card, s, extra = []) {
  e.preventDefault();
  const moveTo = boardLanes().filter(l => l.start !== lane.start).map(l => ['board', lanePath(l), () => edit(K.moveCard(text, card, l, null, isComplete(s, l)))]);
  const del = ['trash', '!Delete card', () => edit(K.deleteCard(text, card))];
  const items = lane.archive ? [['board', 'Move to list', moveTo], '-', del] : [
    ...extra,
    ['edit', 'Edit card', () => editCard(e.target.closest('.card') || e.target.closest('tr').cells[1], card)],
    ['note', 'New note from card', () => noteFromCard(card)],
    ['link', 'Copy link to card', () => {
      const { id, changes } = K.blockId(text, card);
      if (changes.length) edit(changes);
      vscode.postMessage({ type: 'copy', text: `[[${note.title}#^${id}]]` });
    }],
    '-',
    ['copy', 'Duplicate card', () => edit(K.duplicateCard(text, card))],
    ['before', 'Insert card before', () => adder(lane, card.start)],
    ['after', 'Insert card after', () => adder(lane, card.end)],
    ['up', 'Move to top', () => edit(K.moveCard(text, card, lane, lane.cards[0]))],
    ['down', 'Move to bottom', () => edit(K.moveCard(text, card, lane, null))],
    ['archive', 'Archive card', () => edit(K.archiveCards(text, [card]))],
    del,
    '-',
    ['date', 'Add date', () => pickDate(card)],
    '-',
    ['board', 'Move to list', moveTo],
  ];
  menu(e.clientX, e.clientY, items);
}

// Move lane `li` and its sublanes before lane `to` (an index, lanes.length for the end) at heading `level`,
// keeping the `list-collapse` flags with their lanes.
function moveBlock(lanes, li, to, level) {
  const n = K.subtreeSize(lanes, li), fold = K.settings(text)['list-collapse'];
  const changes = K.moveLane(text, lanes[li], lanes[to] || null, level);
  if (!changes.length) return;
  edit([...changes, ...(fold ? K.setSetting(text, 'list-collapse', K.moveFlags(fold, li, n, to, lanes.length).map(f => !!f)) : [])]);
}

// `li` is the lane's index among the board lanes, which Obsidian's `list-collapse` flags follow.
// `sortItems` replaces the file sort (the tasks view sorts the view, not the file).
function laneMenu(e, lane, li, extra = [], sortItems = null) {
  const sort = (by, dir) => () => edit(K.sortLane(text, lane, by, dir));
  const lanes = boardLanes(), n = K.subtreeSize(lanes, li), pi = lanes.findIndex(l => l.start === lane.parent?.start);
  const add = (at, level) => () => { renameNext = at; edit([...K.addLane(text, 'New list', lanes[at] || null, level), ...K.foldSplice(text, at, 0, 1)]); };
  // A list can go into any list outside its own subtree; it becomes the last sublist there.
  const into = lanes.map((l, i) => [l, i]).filter(([l, i]) => (i < li || i >= li + n) && l.level < 6)
    .map(([l, i]) => ['board', lanePath(l), () => moveBlock(lanes, li, i + K.subtreeSize(lanes, i), l.level + 1)]);
  menu(e.clientX, e.clientY, [
    ['edit', 'Edit list', () => { renameNext = li; showBoard(); }],
    ['archive', 'Archive cards', () => edit(K.archiveCards(text, K.checkedInTree(lanes, li)))],
    '-',
    ['listBefore', 'Insert list before', add(li, lane.level)],
    ['listAfter', 'Insert list after', add(li + n, lane.level)],
    ...(lane.level < 6 ? [['plus', 'Add sublist', add(li + n, lane.level + 1)]] : []),
    '-',
    ['board', 'Move into list', into],
    ...(pi >= 0 ? [['listBefore', 'Move out of ' + lane.parent.title, () => moveBlock(lanes, li, pi + K.subtreeSize(lanes, pi), lane.parent.level)]] : []),
    '-',
    ['archive', 'Archive list', () => edit([...K.archiveLane(text, lane), ...K.foldSplice(text, li, n)])],
    ['trash', n > 1 ? '!Delete list and its sublists' : '!Delete list', () => edit([...K.deleteLane(text, lane), ...K.foldSplice(text, li, n)])],
    '-',
    ['sort', 'Sort by', sortItems || [
      ['date', 'Date, oldest first', sort('date', 'asc')], ['date', 'Date, newest first', sort('date', 'desc')],
      ['text', 'Card text A to Z', sort('text', 'asc')], ['text', 'Card text Z to A', sort('text', 'desc')]]],
    ...extra,
  ]);
}

// Edit list: name plus Obsidian's "mark cards in this list as complete" switch.
function editLane(title, lane) {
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
    const v = name.value.trim() || lane.title, list = done.filter(t => t !== lane.title);
    if (box.checked) list.push(v);
    const changes = [...(v !== lane.title ? K.renameLane(text, lane, v) : []), ...(JSON.stringify(list) !== JSON.stringify(done) ? K.setSetting(text, 'complete-lists', list) : [])];
    if (changes.length) edit(changes); else showBoard();
  };
  name.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') save(); if (e.key === 'Escape') { closed = true; showBoard(); } };
  form.onfocusout = () => setTimeout(() => { if (!form.contains(document.activeElement)) save(); });
  form.append(name, label);
  title.replaceWith(form);
  name.focus();
  name.select();
}

function applyFilter() {
  const q = query.toLowerCase();
  for (const c of root.querySelectorAll('[data-search]')) c.hidden = !!q && !c.dataset.search.includes(q);
}

function cardEl(card, lane, li, s, drag) {
  const node = el('article', 'card' + (card.checked ? ' done' : ''));
  node.dataset.start = card.start;
  if (cardChanged(text, card)) node.classList.add('changed');
  node.dataset.search = searchKey(card);
  node.draggable = true;
  node.ondragstart = e => { e.stopPropagation(); drag.v = { card }; node.classList.add('dragging'); };
  node.ondragend = () => node.classList.remove('dragging');
  node.ondragover = e => { if (drag.v?.card) { e.preventDefault(); node.classList.add('over'); } };
  node.ondragleave = () => node.classList.remove('over');
  node.ondrop = e => { if (!drag.v?.card) return; e.preventDefault(); e.stopPropagation(); drag.drop(lane, li, card); };
  node.oncontextmenu = e => cardMenu(e, lane, card, s);
  node.ondblclick = e => { if (!lane.archive && !e.target.closest('a,input')) editCard(node, card); };
  const row = el('div', 'row');
  if (card.checked !== null && s['show-checkboxes'] !== false) {
    const box = el('input');
    box.type = 'checkbox';
    box.checked = card.checked;
    box.onclick = () => edit(K.toggle(text, card.marker));
    row.append(box);
  }
  const body = el('div', 'body');
  body.innerHTML = inline(card.text.replace(/\s\^[\w-]+$/, ''));
  const more = iconBtn('dots', 'Card menu (or right-click)', 'more');
  more.onclick = e => cardMenu(e, lane, card, s);
  row.append(body, more);
  node.append(row);
  if (card.subs.length) {
    const ul = el('ul');
    for (const sub of card.subs) {
      const item = el('li', sub.checked ? 'done' : '');
      if (sub.checked !== null) {
        const b = el('input');
        b.type = 'checkbox';
        b.checked = sub.checked;
        b.onclick = () => edit(K.toggle(text, sub.marker));
        item.append(b);
      }
      const span = el('span');
      span.innerHTML = inline(sub.text);
      item.append(span);
      ul.append(item);
    }
    const n = card.subs.filter(x => x.checked !== null), d = n.filter(x => x.checked).length;
    if (n.length) {
      const bar = el('div', 'progress');
      bar.style.setProperty('--p', d / n.length);
      bar.title = `${d} of ${n.length} done`;
      node.append(bar);
    }
    node.append(ul);
  }
  return node;
}

function laneEl(lane, li, s, collapsed, drag) {
  const col = el('section', 'lane');
  col.dataset.start = lane.start;
  if (lane.archive) col.classList.add('archive');
  if (collapsed) col.classList.add('collapsed');
  if (lane.title === ddmmyy()) col.classList.add('today');
  if (isComplete(s, lane)) col.classList.add('complete');
  const head = el('header');
  const grip = el('span', 'grip');
  grip.innerHTML = icon('grip');
  const fold = iconBtn('chevron', collapsed ? 'Expand list' : 'Collapse list', 'fold');
  fold.onclick = () => {
    const n = boardLanes().length, cur = s['list-collapse'] || [];
    edit(K.setSetting(text, 'list-collapse', Array.from({ length: n }, (_, i) => i === li ? !collapsed : !!cur[i])));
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
    head.ondragstart = e => { drag.v = { lane, li }; e.dataTransfer.effectAllowed = 'move'; };
    head.ondragend = clearDrop;
    head.oncontextmenu = e => { e.preventDefault(); laneMenu(e, lane, li); };
    title.ondblclick = () => editLane(title, lane);
  }
  col.append(head);
  // A dragged list goes before or after this lane near its edges and inside it (last sublist) in the middle.
  const zone = e => {
    const r = col.getBoundingClientRect(), row = getComputedStyle(col.parentElement).flexDirection === 'row';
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
  col.ondragleave = e => { if (!col.contains(e.relatedTarget)) col.classList.remove('over', 'drop-before', 'drop-after'); };
  col.ondrop = e => { e.preventDefault(); e.stopPropagation(); clearDrop(); drag.drop(lane, li, null); };
  if (renameNext === li) {
    renameNext = null;
    setTimeout(() => editLane(title, lane));
  }
  if (collapsed) return col;
  const list = el('div', 'cards');
  for (const card of lane.cards) list.append(cardEl(card, lane, li, s, drag));
  col.append(list);
  if (!lane.archive) {
    const add = el('button', 'add', '+ Add a card');
    add.onclick = () => inputIn(add, '', 'Card title, Enter to add, Esc to cancel', v => edit(K.addCard(text, lane, v, s['new-card-insertion-method'] === 'prepend')));
    col.append(add);
  }
  return col;
}

// Tasks view, Google Tasks style: the lists on the left (a tick shows the list on the right),
// one rounded box per shown top list, a circle completes a card, completed cards fold under "Completed".
// Which lists are hidden or folded in the sidebar is kept by the host per note, never in the file.
let hidden = new Set(), folded = new Set(), shut = new Set(), listsOpen = true, sideOpen = true;
// Boxes grouped by date (top list titles) and folded date groups (`list title` + newline + group key).
let groups = new Set(), gshut = new Set();
// Sort by per box (top list title to a tasksort key); a box not in it keeps My order (file order).
let sorts = new Map();
const openDone = new Set();
export const setTasksState = (st = {}) => { hidden = new Set(st.hidden || []); folded = new Set(st.folded || []); shut = new Set(st.shut || []); sideOpen = st.side !== false; groups = new Set(st.groups || []); gshut = new Set(st.gshut || []); sorts = new Map(Object.entries(st.sort || {})); };
const saveTasksState = () => vscode.postMessage({ type: 'tasksState', state: { hidden: [...hidden], folded: [...folded], shut: [...shut], side: sideOpen, groups: [...groups], gshut: [...gshut], sort: Object.fromEntries(sorts) } });

function circle(card) {
  if (card.checked === null) return el('span', 'circle none');
  const b = el('button', 'circle');
  b.innerHTML = icon('check');
  b.title = card.checked ? 'Mark not done' : 'Mark done';
  b.onclick = () => edit(K.toggle(text, card.marker));
  return b;
}

// After "Add a task": Today, Tomorrow and Pick date sit under the new task for 5 seconds. Untouched, the task keeps
// no date; a choice sets it. `offer` survives re-renders until it is chosen or the time is up.
let offer = null;
const startOffer = title => {
  clearTimeout(offer?.timer);
  const o = offer = { title: title.replace(/\s*\n\s*/g, ' ').trim() };
  o.timer = setTimeout(() => { if (offer === o) { offer = null; root.querySelector('.offer')?.remove(); } }, 5000);
};
const endOffer = () => { clearTimeout(offer?.timer); offer = null; root.querySelector('.offer')?.remove(); };
function offerEl(card, lane) {
  const bar = el('div', 'offer');
  const plus = n => { const d = new Date(today() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  for (const [name, d] of [['Today', today()], ['Tomorrow', plus(1)]]) {
    const b = el('button', 'chip', name);
    b.onclick = () => { endOffer(); setWhen(card, lane, d, ''); };
    bar.append(b);
  }
  const other = el('button', 'chip', 'Pick date');
  other.onclick = () => { endOffer(); datePicker(other, card, lane); };
  bar.append(other);
  return bar;
}

// Google-style date box (tasks view only): a month grid, a time field, Remove, Cancel and Done.
let pickEl = null;
const closePick = () => { pickEl?.remove(); pickEl = null; };
addEventListener('mousedown', e => { if (pickEl && !pickEl.contains(e.target)) closePick(); });

function datePicker(anchor, card, lane) {
  closePick();
  const cur = K.dateOf(card.text);
  let sel = cur || K.dayOf(lane.title), [y, m] = (cur || today()).split('-').map(Number);
  const box = pickEl = el('div', 'gpick');
  box.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') closePick(); };
  const head = el('div', 'ghead'), label = el('span');
  const prev = iconBtn('right', 'Previous month', 'nav prev'), next = iconBtn('right', 'Next month', 'nav');
  head.append(label, prev, next);
  const grid = el('div', 'ggrid');
  const time = el('input');
  time.type = 'time';
  time.value = K.timeOf(card.text).padStart(5, '0').replace(/^0{5}$/, '');
  const trow = el('label', 'gtime');
  trow.innerHTML = icon('clock');
  trow.append(time);
  const rm = el('button', 'glink', 'Remove'), cancel = el('button', 'glink', 'Cancel'), done = el('button', 'gdone', 'Done');
  rm.hidden = !cur;
  const foot = el('div', 'gfoot');
  foot.append(rm, el('span'), cancel, done);
  const iso = dt => dt.toISOString().slice(0, 10);
  const draw = () => {
    label.textContent = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    grid.innerHTML = '';
    for (const d of 'SMTWTFS') grid.append(el('span', 'dow', d));
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    for (let i = 0; i < 42; i++) {
      const dt = new Date(Date.UTC(y, m - 1, 1 - first + i)), d = iso(dt);
      const b = el('button', 'day' + (dt.getUTCMonth() !== m - 1 ? ' out' : '') + (d === today() ? ' today' : '') + (d === sel ? ' sel' : ''), String(dt.getUTCDate()));
      b.onclick = () => { sel = d; draw(); };
      grid.append(b);
    }
  };
  prev.onclick = () => { if (--m < 1) { m = 12; y--; } draw(); };
  next.onclick = () => { if (++m > 12) { m = 1; y++; } draw(); };
  const save = (d, t) => { closePick(); setWhen(card, lane, d, t); };
  cancel.onclick = closePick;
  rm.onclick = () => save('', '');
  done.onclick = () => { if (sel) save(sel, time.value); else closePick(); };
  draw();
  box.append(head, grid, trow, foot);
  document.body.append(box);
  const r = anchor.getBoundingClientRect(), w = box.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(r.left, innerWidth - w.width - 8)) + 'px';
  box.style.top = (r.bottom + 6 + w.height > innerHeight ? Math.max(8, r.top - w.height - 6) : r.bottom + 6) + 'px';
}

// A card in a day list (`DD/MM/YY`), or in a list that holds day lists (a week), moves to the day list of its new
// date when one exists, like the /todo rule; a day-list card whose date is cleared goes back to the list above it.
function setWhen(card, lane, d, t) {
  edit(K.setWhen(text, card, d, t));
  const lanes = boardLanes(), own = lanes.find(l => l.start === lane.start) || lane, isDay = !!K.dayOf(own.title);
  const under = l => !!l.parent && (l.parent.start === own.start || under(l.parent));
  const target = d ? lanes.find(l => K.dayOf(l.title) === d && (isDay || under(l))) : isDay && own.parent;
  if (!target || target.start === own.start) return;
  const moved = lanes.flatMap(l => l.cards).find(c => c.start === card.start);
  if (moved) edit(K.moveCard(text, moved, target, null));
}

// In a sorted box a task takes no drop of its own (its place comes from the sort): the drop falls through to its list.
function taskEl(card, lane, s, drag, sorted = false) {
  const node = el('article', 'card task' + (card.checked ? ' done' : ''));
  node.dataset.start = card.start;
  if (cardChanged(text, card)) node.classList.add('changed');
  node.dataset.search = searchKey(card);
  // Drag a task onto another task to put it before that one, in that task's list.
  node.draggable = true;
  node.ondragstart = e => { e.stopPropagation(); drag.v = { card }; e.dataTransfer.effectAllowed = 'move'; node.classList.add('dragging'); };
  node.ondragend = () => { node.classList.remove('dragging'); drag.v = null; clearTaskDrop(); };
  node.ondragover = e => { if (!drag.v?.card || sorted) return; e.preventDefault(); e.stopPropagation(); clearTaskDrop(); node.classList.add('over'); };
  node.ondragleave = () => node.classList.remove('over');
  node.ondrop = e => {
    if (!drag.v?.card || sorted) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    const d = drag.v.card;
    drag.v = null;
    if (d.start !== card.start) edit(K.moveCard(text, d, lane, card, isComplete(s, lane)));
  };
  node.ondblclick = e => { if (!e.target.closest('a,button')) editCard(node, card); };
  const body = el('div', 'body');
  const title = el('div', 'title');
  title.innerHTML = inline(K.withoutDate(card.text).replace(/\s\^[\w-]+$/, ''));
  body.append(title);
  for (const sub of card.subs) {
    const row = el('div', 'sub' + (sub.checked ? ' done' : ''));
    const span = el('span');
    span.innerHTML = inline(sub.text);
    row.append(circle(sub), span);
    body.append(row);
  }
  // A card in a day list shows that day like a due date, Google style.
  const due = K.dateOf(card.text) || K.dayOf(lane.title), at = K.timeOf(card.text);
  if (due) {
    const chip = el('button', 'chip' + (due < today() && !card.checked ? ' past' : ''));
    chip.innerHTML = icon('clock') + `<span>${esc(K.dueLabel(due, today()) + (at ? ', ' + at : ''))}</span>`;
    chip.title = 'Change date';
    chip.onclick = () => datePicker(chip, card, lane);
    body.append(chip);
  }
  if (offer && !due && !card.checked && K.withoutDate(card.text) === offer.title) body.append(offerEl(card, lane));
  const date = iconBtn('date', due ? 'Change date' : 'Add date', 'more pick');
  date.onclick = () => datePicker(date, card, lane);
  const addSub = () => {
    const spot = el('div');
    body.insertBefore(spot, body.querySelector('.chip'));
    inputIn(spot, '', 'Subtask, Enter to add, Esc to cancel', v => edit(K.addSub(text, card, v)), 1);
  };
  const extra = card.checked ? [] : [['plus', 'Add a subtask', addSub], '-'];
  node.oncontextmenu = e => cardMenu(e, lane, card, s, extra);
  const more = iconBtn('dots', 'Card menu (or right-click)', 'more');
  more.onclick = e => cardMenu(e, lane, card, s, extra);
  // One click to a subtask on hover, next to the date button, instead of the long way through the menu.
  const subBtn = card.checked ? [] : [iconBtn('plus', 'Add a subtask', 'more subadd')];
  if (subBtn[0]) subBtn[0].onclick = addSub;
  node.append(circle(card), body, ...subBtn, date, more);
  return node;
}

// One box per top list: its own cards, then each shown sublist (a named section, shown even when empty; a day list's
// cards carry its day as a chip, an empty day list is left out), all completed cards folded at the bottom like Google Tasks.
function taskList(top, li, lanes, s, drag) {
  const under = l => !!l.parent && (l.parent === top || under(l.parent));
  const parts = [[top, ''], ...lanes.filter(l => under(l) && !hidden.has(l.title))
    .map(l => [l, K.dayOf(l.title) ? '' : l.title])];
  const box = el('section', 'lane tlist');
  box.dataset.start = top.start;
  const head = el('header');
  const title = el('h3', null, top.title);
  title.ondblclick = () => editLane(title, top);
  const more = iconBtn('dots', 'List menu', 'more');
  // Group by date is a view switch per box, kept by the host like hidden and folded lists, never in the file.
  const grouped = groups.has(top.title), mode = sorts.get(top.title) || '';
  const extra = ['-', [grouped ? 'check' : 'date', 'Group by date', () => { if (grouped) groups.delete(top.title); else groups.add(top.title); saveTasksState(); showBoard(); }]];
  // Sort by is a view setting of the box too: it orders the open tasks of the box, its day lists included.
  const sortItems = SORTS.map(o => [o.key === mode ? 'check' : 'blank', o.name, () => { if (o.key) sorts.set(top.title, o.key); else sorts.delete(top.title); saveTasksState(); showBoard(); }]);
  more.onclick = e => laneMenu(e, top, li, extra, sortItems);
  head.oncontextmenu = e => { e.preventDefault(); laneMenu(e, top, li, extra, sortItems); };
  head.append(title, more);
  // New tasks go on top, like Google Tasks, into the box's own list with no day; the date box puts one on a day.
  const into = top;
  // Drag the title to move the list with its sublists: near the box's left or right edge it goes before or after
  // this box, in the middle it becomes this box's last sublist. A task dropped on the box joins the list new tasks go to.
  head.draggable = true;
  head.ondragstart = e => { drag.v = { lane: top, li }; e.dataTransfer.effectAllowed = 'move'; box.classList.add('dragging'); };
  head.ondragend = () => { box.classList.remove('dragging'); drag.v = null; clearTaskDrop(); };
  const zone = e => {
    const r = box.getBoundingClientRect(), edge = Math.min(60, r.width / 4);
    return e.clientX - r.left < edge ? 'before' : r.right - e.clientX < edge ? 'after' : top.level < 6 ? 'into' : 'after';
  };
  box.ondragover = e => {
    const d = drag.v;
    if (!d || (d.lane && ownTree(lanes, d.li, li))) return;
    e.preventDefault();
    drag.zone = d.lane ? zone(e) : 'into';
    clearTaskDrop();
    box.classList.add(drag.zone === 'into' ? 'over' : 'drop-' + drag.zone);
  };
  box.ondragleave = e => { if (!box.contains(e.relatedTarget)) box.classList.remove('over', 'drop-before', 'drop-after'); };
  box.ondrop = e => {
    e.preventDefault();
    clearTaskDrop();
    const d = drag.v;
    drag.v = null;
    if (d?.card) edit(K.moveCard(text, d.card, into, null, isComplete(s, into)));
    else if (d?.lane && !ownTree(lanes, d.li, li)) {
      const end = li + K.subtreeSize(lanes, li);
      moveBlock(lanes, d.li, drag.zone === 'before' ? li : end, drag.zone === 'into' ? top.level + 1 : top.level);
    }
  };
  const add = el('button', 'add');
  add.innerHTML = icon('addTask') + '<span>Add a task</span>';
  add.onclick = () => inputIn(add, '', into === top ? 'Title, Enter to add, Esc to cancel' : `Title (goes to ${into.title}), Enter to add`, v => { startOffer(v); edit(K.addCard(text, into, v, true)); }, 1);
  box.append(head, add);
  // A section folded with its arrow shows only its name and open count; its own sublists hide with it.
  const inShut = l => !!l.parent && l.parent !== top && (shut.has(l.parent.title) || inShut(l.parent));
  if (grouped || mode) dateGroups(box, parts, inShut, lanes, s, drag, grouped, mode, sortItems);
  else for (const [lane, label] of parts) {
    if (inShut(lane)) continue;
    const open = lane.cards.filter(c => !c.checked);
    if (!open.length && !label) continue; // a named sublist shows even when empty
    if (label) box.append(sectionEl(lane, label, lanes, s, drag, open.length, sortItems));
    if (label && shut.has(lane.title)) continue;
    const list = el('div', 'cards');
    for (const c of open) list.append(taskEl(c, lane, s, drag));
    // A task dropped below the last task of a section goes to the end of that section's list.
    list.ondragover = e => { if (!drag.v?.card) return; e.preventDefault(); e.stopPropagation(); clearTaskDrop(); box.classList.add('over'); };
    list.ondrop = e => {
      if (!drag.v?.card) return;
      e.preventDefault();
      e.stopPropagation();
      clearTaskDrop();
      const d = drag.v.card;
      drag.v = null;
      edit(K.moveCard(text, d, lane, null, isComplete(s, lane)));
    };
    box.append(list);
  }
  const done = parts.flatMap(([lane]) => lane.cards.filter(c => c.checked).map(c => [c, lane]));
  if (done.length) {
    const open = openDone.has(top.title);
    const t = el('button', 'done-toggle' + (open ? ' open' : ''));
    t.innerHTML = icon('chevron') + `<span>Completed (${done.length})</span>`;
    t.onclick = () => { if (open) openDone.delete(top.title); else openDone.add(top.title); showBoard(); };
    box.append(t);
    if (open) for (const [c, lane] of done) box.append(taskEl(c, lane, s, drag));
  }
  if (renameNext === li) { renameNext = null; setTimeout(() => editLane(title, top)); }
  return box;
}

// Grouped box: the box's own tasks and its day lists form one run, each named section starts its own run (its day
// lists join it). A run shows its undated tasks first with no heading, then Today (with overdue), Tomorrow and After.
// Dropping a task on Today or Tomorrow sets that date, the user's choice; After takes no drop, it names no day.
// Not grouped but sorted (`mode`): each run is one list in sort order. Grouped and sorted: the sort applies inside
// each group. A sorted run takes drops on its list only: a task goes to the end of the run's list (no reorder).
function dateGroups(box, parts, inShut, lanes, s, drag, grouped = true, mode = '', sortItems = null) {
  const runs = [];
  for (const [lane, label] of parts) {
    if (inShut(lane)) continue;
    if (label || !runs.length) runs.push({ lane, label, items: [] });
    runs.at(-1).items.push(...lane.cards.filter(c => !c.checked).map(c => ({ c, lane })));
  }
  const now = today(), dayFor = { '': null, today: now, tomorrow: plusDays(now, 1), after: null };
  const dueOf = x => K.dateOf(x.c.text) || K.dayOf(x.lane.title);
  const whenOf = x => { const d = dueOf(x), t = K.timeOf(x.c.text); return d && t ? d + ' ' + t.padStart(5, '0') : d; };
  const titleOf = x => K.withoutDate(x.c.text);
  for (const run of runs) {
    if (run.label) box.append(sectionEl(run.lane, run.label, lanes, s, drag, run.lane.cards.filter(c => !c.checked).length, sortItems));
    if (run.label && shut.has(run.lane.title)) continue;
    const gs = grouped ? groupByDate(run.items, dueOf, now) : run.items.length ? [{ key: '', items: run.items }] : [];
    for (const g of gs) {
      if (mode) g.items = sortTasks(g.items, mode, whenOf, titleOf);
      const d = dayFor[g.key], key = run.lane.title + '\n' + g.key, closed = gshut.has(key), takes = !g.key || !!d;
      const over = (e, target) => {
        if (!drag.v?.card) return;
        e.stopPropagation();
        if (!takes) return;
        e.preventDefault();
        clearTaskDrop();
        target.classList.add('over');
      };
      // Undated: to the end of the run's list. Today or Tomorrow: setWhen, which also moves a day-list card.
      const drop = e => {
        if (!drag.v?.card || !takes) return;
        e.preventDefault();
        e.stopPropagation();
        clearTaskDrop();
        const c = drag.v.card, own = lanes.find(l => l.cards.some(x => x.start === c.start));
        drag.v = null;
        if (!d) { if (!(mode && run.items.some(x => x.c.start === c.start))) edit(K.moveCard(text, c, run.lane, null, isComplete(s, run.lane))); }
        else if (own) setWhen(c, own, d, K.timeOf(c.text));
      };
      if (g.key) {
        const head = el('div', 'gsec ggroup' + (closed ? ' shut' : ''));
        const fold = iconBtn('chevron', closed ? 'Expand' : 'Collapse', 'fold');
        head.onclick = () => { if (closed) gshut.delete(key); else gshut.add(key); saveTasksState(); showBoard(); };
        head.append(fold, el('span', null, GROUPS.find(x => x.key === g.key).name), el('small', null, String(g.items.length)));
        head.ondragover = e => over(e, head);
        head.ondragleave = () => head.classList.remove('over');
        head.ondrop = drop;
        box.append(head);
        if (closed) continue;
      }
      const list = el('div', 'cards');
      for (const x of g.items) list.append(taskEl(x.c, x.lane, s, drag, !!mode));
      list.ondragover = e => over(e, box);
      list.ondrop = drop;
      box.append(list);
    }
  }
}

// `li` is the dragged list's index: is `at` that list or one of its sublists?
const ownTree = (lanes, li, at) => at >= li && at < li + K.subtreeSize(lanes, li);

const clearTaskDrop = () => { for (const o of root.querySelectorAll('.over, .drop-before, .drop-after')) o.classList.remove('over', 'drop-before', 'drop-after'); };

// A named sublist inside a box: drag its name to move it with its own sublists; a list dropped on it goes before or
// after it (upper or lower half) at its level, a task dropped on it goes to the end of that sublist.
function sectionEl(lane, label, lanes, s, drag, n, sortItems = null) {
  const closed = shut.has(lane.title);
  const sec = el('div', 'gsec' + (closed ? ' shut' : ''));
  const fold = iconBtn('chevron', closed ? 'Expand' : 'Collapse', 'fold');
  fold.onclick = e => { e.stopPropagation(); if (closed) shut.delete(lane.title); else shut.add(lane.title); saveTasksState(); showBoard(); };
  sec.append(fold, el('span', null, label));
  if (closed && n) sec.append(el('small', null, String(n)));
  const li = lanes.indexOf(lane);
  // The same list menu as a box (rename, add, move, archive, delete): dots button or right-click.
  const more = iconBtn('dots', 'List menu', 'more');
  more.onclick = e => { e.stopPropagation(); laneMenu(e, lane, li, [], sortItems); };
  sec.oncontextmenu = e => { e.preventDefault(); laneMenu(e, lane, li, [], sortItems); };
  // Add a task straight into this section, next to its name; the box's own Add a task stays at the top.
  const plus = iconBtn('plus', `Add a task to ${label}`, 'more secadd');
  plus.onclick = e => {
    e.stopPropagation();
    if (closed) { shut.delete(lane.title); saveTasksState(); }
    const spot = el('div');
    sec.after(spot);
    inputIn(spot, '', `Title (goes to ${label}), Enter to add, Esc to cancel`, v => { startOffer(v); edit(K.addCard(text, lane, v, true)); }, 1);
  };
  sec.append(plus, more);
  sec.draggable = true;
  sec.ondragstart = e => { e.stopPropagation(); drag.v = { lane, li }; e.dataTransfer.effectAllowed = 'move'; sec.classList.add('dragging'); };
  sec.ondragend = () => { sec.classList.remove('dragging'); drag.v = null; clearTaskDrop(); };
  const half = e => { const r = sec.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? 'before' : 'after'; };
  sec.ondragover = e => {
    const d = drag.v;
    if (!d || (d.lane && ownTree(lanes, d.li, li))) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    sec.classList.add(d.card ? 'over' : 'drop-' + half(e));
  };
  sec.ondragleave = () => sec.classList.remove('over', 'drop-before', 'drop-after');
  sec.ondrop = e => {
    const d = drag.v;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    clearTaskDrop();
    drag.v = null;
    if (d.card) edit(K.moveCard(text, d.card, lane, null, isComplete(s, lane)));
    else if (!ownTree(lanes, d.li, li)) moveBlock(lanes, d.li, half(e) === 'before' ? li : li + K.subtreeSize(lanes, li), lane.level);
  };
  // Double-click renames; a sublist just made with Add sublist opens for its name.
  sec.ondblclick = () => editLane(sec, lane);
  if (renameNext === li) { renameNext = null; setTimeout(() => editLane(sec, lane)); }
  return sec;
}

function tasksView(lanes, s) {
  const wrap = el('div', 'tasks-view');
  // The lists panel sits on the right and folds to a thin strip with one button.
  const side = el('nav', 'tasks-side' + (sideOpen ? '' : ' shut'));
  const toggle = iconBtn('right', sideOpen ? 'Hide lists' : 'Show lists', 'side-toggle');
  toggle.onclick = () => { sideOpen = !sideOpen; saveTasksState(); showBoard(); };
  side.append(toggle);
  const all = el('div', 'all');
  all.innerHTML = icon('tasks') + '<span>All tasks</span>';
  const head = el('button', 'lists-head' + (listsOpen ? ' open' : ''));
  head.innerHTML = '<span>Lists</span>' + icon('chevron');
  head.onclick = () => { listsOpen = !listsOpen; showBoard(); };
  side.append(all, head);
  const main = el('div', 'tasks-main');
  const top = Math.min(...lanes.map(l => l.level));
  const inFolded = l => !!l.parent && (folded.has(l.parent.title) || inFolded(l.parent));
  // One drag for the whole view: a task ({card}) or a list with its sublists ({lane, li}), from a box or the sidebar.
  const drag = { v: null, zone: 'into' };
  lanes.forEach((lane, li) => {
    if (listsOpen && !inFolded(lane)) side.append(listRow(lane, li));
    if (!lane.parent && !hidden.has(lane.title)) main.append(taskList(lane, li, lanes, s, drag));
  });
  renameNext = null; // a new day sublist has no header to rename in
  // A sidebar row: fold arrow (lists with sublists), tick, name, open count; drag it to move the list and its sublists.
  // A list dropped on a row goes before or after it; a task dropped on a row goes to the end of that list.
  function listRow(lane, li) {
    const row = el('label', 'list-row');
    row.style.paddingLeft = 4 + (lane.level - top) * 16 + 'px';
    const kids = K.subtreeSize(lanes, li) > 1;
    const fold = iconBtn('chevron', folded.has(lane.title) ? 'Expand' : 'Collapse', 'fold' + (folded.has(lane.title) ? ' shut' : ''));
    fold.style.visibility = kids ? '' : 'hidden';
    fold.onclick = e => { e.preventDefault(); if (folded.has(lane.title)) folded.delete(lane.title); else folded.add(lane.title); saveTasksState(); showBoard(); };
    const box = el('input');
    box.type = 'checkbox';
    box.checked = !hidden.has(lane.title);
    box.onchange = () => { if (box.checked) hidden.delete(lane.title); else hidden.add(lane.title); saveTasksState(); showBoard(); };
    row.append(fold, box, el('span', 'name', lane.title), el('small', null, String(lane.cards.filter(c => !c.checked).length)));
    row.draggable = true;
    const half = e => { const r = row.getBoundingClientRect(); return e.clientY < r.top + r.height / 2 ? 'before' : 'after'; };
    const own = () => !!drag.v?.lane && ownTree(lanes, drag.v.li, li);
    row.ondragstart = e => { drag.v = { lane, li }; e.dataTransfer.effectAllowed = 'move'; };
    row.ondragend = () => { drag.v = null; clearTaskDrop(); };
    row.ondragover = e => { if (!drag.v || own()) return; e.preventDefault(); clearTaskDrop(); row.classList.add(drag.v.card ? 'over' : 'drop-' + half(e)); };
    row.ondragleave = () => row.classList.remove('over', 'drop-before', 'drop-after');
    row.ondrop = e => {
      e.preventDefault();
      clearTaskDrop();
      const d = drag.v;
      drag.v = null;
      if (d?.card) edit(K.moveCard(text, d.card, lane, null, isComplete(s, lane)));
      else if (d?.lane && !ownTree(lanes, d.li, li)) moveBlock(lanes, d.li, half(e) === 'before' ? li : li + K.subtreeSize(lanes, li), lane.level);
    };
    return row;
  }
  if (listsOpen) {
    const add = el('button', 'add-lane');
    add.innerHTML = icon('add') + '<span>Create new list</span>';
    add.onclick = () => inputIn(add, '', 'List name, Enter to add', v => edit(K.addLane(text, v.replace(/\s*\n\s*/g, ' '))), 1);
    side.append(add);
  }
  if (!sideOpen) side.replaceChildren(toggle);
  wrap.append(main, side);
  wrap.onclick = e => { const a = e.target.closest('a[data-target],a[data-href]'); if (a) follow(a); };
  return wrap;
}

// Swim lanes: the lists stay columns and every tag gets a row; a card sits in the row of its first tag (No tag: none).
// Dropping a card in another list moves it, in another row gives it that row's tag as its first tag.
function swimView(lanes, s) {
  const wrap = el('div', 'board swimboard'), grid = el('div', 'swim-grid'), shared = { v: null };
  if (s['lane-width']) wrap.style.setProperty('--lane', s['lane-width'] + 'px');
  grid.style.gridTemplateColumns = `repeat(${lanes.length || 1}, var(--lane))`;
  grid.replaceChildren(...lanes.map(lane => { const h = el('div', 'swim-head'); h.append(el('h3', null, lanePath(lane)), el('small', null, String(lane.cards.length))); return h; }));
  // Cards are found again by index after the first edit, which moves every offset.
  const drop = (lane, li, row, before) => {
    const d = shared.v;
    shared.v = null;
    if (!d?.card) return;
    const src = lanes.findIndex(l => l.cards.some(c => c.start === d.card.start));
    if (src < 0) return;
    const ci = lanes[src].cards.findIndex(c => c.start === d.card.start), bi = before ? lane.cards.findIndex(c => c.start === before.start) : -1;
    const plan = swimDrop(d.card, lanes[src], lane, row.tag, before);
    if (plan.tag !== undefined) edit(retag(text, d.card, plan.tag));
    if (!plan.move) return;
    const now = boardLanes(), card = now[src].cards[ci], target = now[li];
    if (card && target) edit(K.moveCard(text, card, target, bi >= 0 ? target.cards[bi] : null, isComplete(s, target)));
  };
  for (const row of swimGrid(lanes)) {
    const label = el('div', 'swim-label');
    label.append(el('span', row.tag ? 'tag' : 'swim-none', row.label), el('small', null, String(row.cells.reduce((n, c) => n + c.length, 0))));
    grid.append(label);
    lanes.forEach((lane, li) => {
      const cell = el('div', 'swim-cell'), list = el('div', 'cards');
      const proxy = { get v() { return shared.v; }, set v(x) { shared.v = x; }, drop: (_l, _i, before) => drop(lane, li, row, before) };
      for (const card of row.cells[li]) list.append(cardEl(card, lane, li, s, proxy));
      const add = el('button', 'add', '+ Add a card');
      add.title = row.tag ? `New card in ${lane.title} with ${row.tag}` : `New card in ${lane.title}`;
      add.onclick = () => inputIn(add, '', 'Card title, Enter to add, Esc to cancel', v => edit(K.addCard(text, lane, row.tag ? `${v.replace(/\s*\n\s*/g, ' ').trim()} ${row.tag}` : v, s['new-card-insertion-method'] === 'prepend')));
      cell.append(list, add);
      cell.ondragover = e => { if (shared.v?.card) { e.preventDefault(); cell.classList.add('over'); } };
      cell.ondragleave = e => { if (!cell.contains(e.relatedTarget)) cell.classList.remove('over'); };
      cell.ondrop = e => { e.preventDefault(); cell.classList.remove('over'); proxy.drop(lane, li, null); };
      grid.append(cell);
    });
  }
  wrap.append(grid);
  wrap.onclick = e => { const a = e.target.closest('a[data-target],a[data-href]'); if (a) follow(a); };
  return wrap;
}

function tableView(lanes, s) {
  const wrap = el('div', 'table-view');
  const table = el('table');
  table.innerHTML = '<thead><tr><th></th><th>Card</th><th>List</th><th>Date</th><th>Tags</th></tr></thead>';
  const body = table.createTBody();
  for (const lane of lanes) for (const card of lane.cards) {
    const tr = body.insertRow();
    tr.dataset.search = searchKey(card);
    tr.oncontextmenu = e => cardMenu(e, lane, card, s);
    const box = el('input');
    box.type = 'checkbox';
    box.checked = !!card.checked;
    box.hidden = card.checked === null;
    box.onclick = () => edit(K.toggle(text, card.marker));
    tr.insertCell().append(box);
    const c = tr.insertCell();
    c.innerHTML = inline(card.text.replace(K.TAG, '$1').replace(/\s*@\{[^}]*\}/g, '').trim());
    if (card.checked) c.className = 'done';
    tr.insertCell().textContent = lanePath(lane);
    tr.insertCell().innerHTML = inline(K.dateOf(card.text) ? `@{${K.dateOf(card.text)}}` : '');
    tr.insertCell().innerHTML = inline(K.tagsOf(card.text).join(' '));
  }
  wrap.append(table);
  return wrap;
}

// Moving a card (onto a lane or before a card) or a lane with its sublanes (before or after the target lane).
const clearDrop = () => { for (const o of root.querySelectorAll('.lane.over, .lane.drop-before, .lane.drop-after')) o.classList.remove('over', 'drop-before', 'drop-after'); };

// A lane dropped before or after a lane takes its level; dropped into it, it becomes its last sublist.
function dropper(lanes, s) {
  const drag = { v: null, zone: 'into' };
  drag.drop = (lane, li, before) => {
    const d = drag.v;
    drag.v = null;
    if (!d) return;
    if (d.lane) {
      if (lane.archive || (li >= d.li && li < d.li + K.subtreeSize(lanes, d.li))) return;
      const end = li + K.subtreeSize(lanes, li);
      if (drag.zone === 'into') moveBlock(lanes, d.li, end, lane.level + 1);
      else moveBlock(lanes, d.li, drag.zone === 'before' ? li : end, lane.level);
    } else if (lane.archive) {
      edit(K.archiveCards(text, [d.card]));
    } else {
      edit(K.moveCard(text, d.card, lane, before, isComplete(s, lane)));
    }
  };
  return drag;
}

export function showBoard() {
  if (pendingText != null) { setText(pendingText); pendingText = null; }
  closeMenu();
  const scroll = root.querySelector('.board, .table-view, .tasks-main');
  const pos = scroll ? [scroll.scrollLeft, scroll.scrollTop] : [0, 0];
  root.innerHTML = '';
  const s = K.settings(text), all = K.parse(text), lanes = all.filter(l => !l.archive);
  const kind = ['list', 'table', 'tasks'].includes(s['kanban-plugin']) ? s['kanban-plugin'] : 'board';
  root.className = 'board-root view-' + kind;
  if (kind === 'table') {
    root.append(tableView(lanes, s));
  } else if (kind === 'tasks') {
    root.append(tasksView(lanes, s));
  } else if (kind === 'board' && swimOn) {
    root.append(swimView(lanes, s));
  } else {
    const board = el('div', 'board');
    if (s['lane-width']) board.style.setProperty('--lane', s['lane-width'] + 'px');
    const collapsed = s['list-collapse'] || [], drag = dropper(lanes, s);
    // Sublanes go inside their parent's box, after its own cards; a collapsed parent hides them.
    const render = (lane, li) => {
      const col = laneEl(lane, li, s, !!collapsed[li], drag);
      const kids = lanes.map((l, i) => [l, i]).filter(([l]) => l.parent === lane);
      if (kids.length && !collapsed[li]) {
        const sub = el('div', 'sublanes');
        for (const [l, i] of kids) sub.append(render(l, i));
        col.append(sub);
        col.classList.add('parent');
      }
      return col;
    };
    lanes.forEach((lane, li) => { if (!lane.parent) board.append(render(lane, li)); });
    const arch = all.find(l => l.archive);
    if (showArchive && arch) board.append(laneEl(arch, -1, s, false, drag));
    const add = el('button', 'add-lane', '+ Add a list');
    add.onclick = () => inputIn(add, '', 'List name, Enter to add', v => edit(K.addLane(text, v.replace(/\s*\n\s*/g, ' '))), 1);
    board.append(add);
    board.onclick = e => { const a = e.target.closest('a[data-target],a[data-href]'); if (a) follow(a); };
    root.append(board);
  }
  for (const c of s['tag-colors'] || []) for (const t of root.querySelectorAll('.tag')) {
    if (t.textContent === c.tagKey) Object.assign(t.style, { color: c.color || '', background: c.backgroundColor || '' });
  }
  const sc = root.querySelector('.board, .table-view, .tasks-main');
  [sc.scrollLeft, sc.scrollTop] = pos;
  applyFilter();
}

// Toolbar like Obsidian's: add list, archive completed cards, switch to text, search, view.
export function toolbar(toggleMode) {
  const box = document.getElementById('bar');
  const q = el('input', 'search');
  q.type = 'search';
  q.placeholder = 'Search cards';
  q.hidden = true;
  q.oninput = () => { query = q.value; applyFilter(); };
  q.onkeydown = e => { if (e.key === 'Escape') { q.value = query = ''; q.hidden = true; applyFilter(); } };
  const add = iconBtn('plus', 'Add a list');
  add.onclick = () => { const b = root.querySelector('.add-lane'); if (b) { b.scrollIntoView({ inline: 'end' }); b.click(); } };
  const arch = iconBtn('archive', 'Archive completed cards');
  arch.onclick = () => edit(K.archiveCards(text, boardLanes().flatMap(l => l.cards.filter(c => c.checked))));
  const swap = iconBtn('text', 'Open as markdown');
  swap.onclick = toggleMode;
  const find = iconBtn('search', 'Search cards');
  find.onclick = () => { q.hidden = !q.hidden; if (!q.hidden) q.focus(); else { q.value = query = ''; applyFilter(); } };
  const eye = iconBtn('eye', 'View');
  eye.onclick = () => {
    const r = eye.getBoundingClientRect(), set = k => () => edit(K.setSetting(text, 'kanban-plugin', k));
    menu(r.left - 150, r.bottom + 4, [
      ['board', 'View as board', set('board')],
      ['text', 'View as list', set('list')],
      ['sort', 'View as table', set('table')],
      ['tasks', 'View as tasks', set('tasks')],
      '-',
      ...(['list', 'table', 'tasks'].includes(K.settings(text)['kanban-plugin']) ? [] : [['rows', swimOn ? 'Hide swim lanes' : 'Swim lanes by tag', () => { swimOn = !swimOn; vscode.postMessage({ type: 'swimState', on: swimOn }); showBoard(); }]]),
      ['archive', showArchive ? 'Hide archive' : 'Show archive', () => { showArchive = !showArchive; showBoard(); }],
    ]);
  };
  const outline = iconBtn('outline', 'Outline');
  box.append(q, add, arch, swap, find, eye, outline);
  return {
    outline,
    show(kanban, board) {
      box.hidden = false;
      swap.hidden = !kanban;
      outline.hidden = board;
      add.hidden = arch.hidden = find.hidden = eye.hidden = !board;
      if (!board) q.hidden = true;
      swap.innerHTML = icon(board ? 'text' : 'board');
      swap.title = board ? 'Open as markdown' : 'Open as board';
    },
  };
}
