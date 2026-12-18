// @ts-check
// What the user sets in the board and the tasks view: kept in memory, or by the host per note, never in the file.
import { vscode } from '../shared.js';

// The board: search text, archive and swim lanes shown, the list to rename next, and an outside change on hold.
// An outside change that arrived while a card, list name or date was open waits in `pending` (see edit.js).
export const ui = { pending: null, query: '', archive: false, rename: null, swim: false };

// Swim lanes on or off for this board: kept by the host per board, never in the file.
/**
 * @param {any} on
 */
export const setSwim = on => {
  ui.swim = !!on;
};

// Tasks view, Google Tasks style. Which lists are hidden or folded in the sidebar is kept by the host per note.
// `groups`: boxes grouped by date (top list titles); `gshut`: folded date groups (`list title` + newline + group key);
// `sorts`: top list title to a tasksort key, a box not in it keeps My order (file order).
export const tasks = {
  hidden: new Set(),
  folded: new Set(),
  shut: new Set(),
  listsOpen: true,
  sideOpen: true,
  groups: new Set(),
  gshut: new Set(),
  sorts: new Map(),
  openDone: new Set(),
};

/**
 * @param {Record<string, any>} [st]
 */
export const setTasksState = (st = {}) => {
  tasks.hidden = new Set(st.hidden || []);
  tasks.folded = new Set(st.folded || []);
  tasks.shut = new Set(st.shut || []);
  tasks.sideOpen = st.side !== false;
  tasks.groups = new Set(st.groups || []);
  tasks.gshut = new Set(st.gshut || []);
  tasks.sorts = new Map(Object.entries(st.sort || {}));
};

export const saveTasksState = () =>
  vscode.postMessage({
    type: 'tasksState',
    state: {
      hidden: [...tasks.hidden],
      folded: [...tasks.folded],
      shut: [...tasks.shut],
      side: tasks.sideOpen,
      groups: [...tasks.groups],
      gshut: [...tasks.gshut],
      sort: Object.fromEntries(tasks.sorts),
    },
  });
