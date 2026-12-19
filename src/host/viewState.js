// @ts-check
// Per-note view settings kept by the host outside the file: folds, tasks view, swim lanes, the outline, the font size.
const vscode = require('vscode');

/**
 * @returns {number}
 */
const fontSize = () => vscode.workspace.getConfiguration('gemd').get('fontSize', 16);

const stateOf = (ctx, name, uri) => ctx.workspaceState.get(name, {})[uri.toString()];

/**
 * What the webview starts with for this note.
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").Uri} uri
 * @returns {{ folds: number[]; outline: boolean; tasks: Partial<TasksState> | undefined; swim: boolean; }}
 */
const initialState = (ctx, uri) => ({
  folds: stateOf(ctx, 'gemd.folds', uri) || [],
  outline: ctx.globalState.get('gemd.outline', false),
  tasks: stateOf(ctx, 'gemd.tasks', uri),
  swim: !!stateOf(ctx, 'gemd.swim', uri),
});

// Writes (or, when `value` is null, removes) this note's entry in one workspace map.
function keep(ctx, name, uri, value) {
  const all = { ...ctx.workspaceState.get(name, {}) };
  if (value != null) all[uri.toString()] = value;
  else delete all[uri.toString()];
  ctx.workspaceState.update(name, all);
}

/**
 * Folded heading lines per note, like Obsidian; the outline switch is one for all notes.
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").Uri} uri
 * @param {number[]} lines
 */
const saveFolds = (ctx, uri, lines) => keep(ctx, 'gemd.folds', uri, lines.length ? lines.map(Number) : null);

/**
 * Lists hidden or folded in the tasks view, per note, outside the file.
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").Uri} uri
 * @param {Partial<TasksState> | undefined} state
 */
function saveTasks(ctx, uri, state) {
  const list = a => (a || []).map(String);
  const st = {
    hidden: list(state?.hidden),
    folded: list(state?.folded),
    shut: list(state?.shut),
    side: state?.side !== false,
    groups: list(state?.groups),
    gshut: list(state?.gshut),
    sort: Object.fromEntries(
      Object.entries(state?.sort || {}).filter(([, v]) => ['soon', 'late', 'title'].includes(v)),
    ),
  };
  const set =
    st.hidden.length ||
    st.folded.length ||
    st.shut.length ||
    !st.side ||
    st.groups.length ||
    st.gshut.length ||
    Object.keys(st.sort).length;
  keep(ctx, 'gemd.tasks', uri, set ? st : null);
}

/**
 * Swim lanes on or off, per board, outside the file.
 * @param {import("vscode").ExtensionContext} ctx
 * @param {import("vscode").Uri} uri
 * @param {boolean} on
 */
const saveSwim = (ctx, uri, on) => keep(ctx, 'gemd.swim', uri, on ? true : null);

/**
 * @param {import("vscode").ExtensionContext} ctx
 * @param {boolean} open
 * @returns {Thenable<void>}
 */
const saveOutline = (ctx, open) => ctx.globalState.update('gemd.outline', !!open);

module.exports = { fontSize, initialState, saveFolds, saveOutline, saveSwim, saveTasks };
