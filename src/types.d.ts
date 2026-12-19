// Shapes the modules share, and the globals that are not in the DOM or Node typings.

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
// The version esbuild bakes into dist/mcp.js.
declare const GEMD_VERSION: string;

/** A text change in offsets of the text it applies to. */
interface Change {
  from: number;
  to: number;
  insert: string;
}

/** A change in lines and characters, the shape VS Code applies. */
interface LineChange {
  from: { line: number; ch: number };
  to: { line: number; ch: number };
  insert: string;
}

/** A line under a card: a sub task (`checked` true or false) or plain text (`checked` null). */
interface SubItem {
  checked: boolean | null;
  text: string;
  marker: number;
}

/** A card of a Kanban list; `checked` is null for a card without a checkbox. */
interface Card {
  start: number;
  lineEnd: number;
  end: number;
  checked: boolean | null;
  text: string;
  marker: number;
  subs: SubItem[];
}

/** A Kanban list (a `##` heading); sublists name their parent. */
interface Lane {
  title: string;
  level: number;
  parent: Lane | null;
  start: number;
  headEnd: number;
  end: number;
  treeEnd?: number;
  cards: Card[];
  insertAt: number;
  archive: boolean;
}

/** The link graph: one node per note, edges as pairs of node indexes. */
interface Graph {
  nodes: { id: string; title: string; degree: number }[];
  edges: [number, number][];
}

/** What the live preview hands the code that marks one syntax node or line. */
interface DecorationContext {
  state: import('@codemirror/state').EditorState;
  doc: import('@codemirror/state').Text;
  /** The end of the front matter, 0 when there is none. */
  fm: number;
  /** The lines the cursor or selection is on. */
  active: Set<number>;
  isActive(from: number, to: number): boolean;
  add(from: number, to: number, deco: import('@codemirror/view').Decoration): void;
  line(pos: number, cls: string): void;
  /** The folded heading lines. */
  folded: Set<number>;
  codeLines: Set<number>;
}

/** What a Base view calls to act on the page it is drawn in. */
interface BaseApi {
  open(path: string): void;
  set(path: string, key: string, payload: { value?: PropValue; typed?: string }): void;
  /** Fold or unfold the group with this label. */
  fold(label: string): void;
  /** Sort by this column, ascending, then descending, then not at all. */
  sort(colId: string): void;
  /** Switch to the view with this index. */
  select(index: number): void;
}

/** What is dragged on a board: a card, or a list with its sublists (`li` is its index). */
interface DragItem {
  card?: Card;
  lane?: Lane;
  li?: number;
}

/** The drag of a board view. `drop` carries it out on `lane` (at index `li`), before the card `before` or at the end. */
interface Drag {
  v: DragItem | null;
  /** Where on a list a dragged list lands: `before`, `after` or `into`. */
  zone: string;
  drop?(lane: Lane, li: number, before: Card | null): void;
}

/** A line of a popup menu: icon, label (a leading `!` asks for a second click) and what it does, or a sub menu. */
type MenuItem = '-' | [string, string, (() => void) | MenuItem[]];

/** The settings of `.obsidian/app.json` that Gemd reads. */
interface AppConfig {
  newLinkFormat?: string;
  useMarkdownLinks?: boolean;
  attachmentFolderPath?: string;
  newFileLocation?: string;
  newFileFolderPath?: string;
}

/** What the tasks view keeps per note, outside the file. */
interface TasksState {
  hidden: string[];
  folded: string[];
  shut: string[];
  side: boolean;
  groups: string[];
  gshut: string[];
  /** Sort mode per list: `soon`, `late` or `title`. */
  sort: Record<string, string>;
}

/** A question to a Base: the same fields the webview sends and the worker receives. */
interface BaseQuery {
  id: string;
  source?: string;
  view?: number | string;
  sort?: { id: string; dir: 'ASC' | 'DESC' } | null;
}

/**
 * What the webview of a note or a Base page sends the host. The page is sandboxed, but the host still checks every
 * field it acts on, because a note can make the page say anything.
 */
type ToHost =
  | { type: 'ready' }
  | { type: 'edit'; changes: LineChange[] }
  | { type: 'folds'; lines: number[] }
  | { type: 'tasksState'; state: Partial<TasksState> }
  | { type: 'swimState'; on: boolean }
  | { type: 'boardEdit'; name: string; changes: LineChange[] }
  | { type: 'outline'; open: boolean }
  | { type: 'open'; target: string }
  | { type: 'warn'; text: string }
  | { type: 'copy'; text: string }
  | { type: 'newNote'; name: string }
  | { type: 'external'; href: string }
  | { type: 'embed'; name: string }
  | { type: 'paste'; ext: string; data: string }
  | { type: 'resolve'; name: string }
  | ({ type: 'baseQuery' } & BaseQuery)
  | { type: 'baseDrop'; id: string }
  | { type: 'baseOpen'; path: string }
  | { type: 'baseSet'; path: string; key: string; value?: PropValue; typed?: string };

/** What the host sends a webview. */
type ToWebview =
  | {
      type: 'init';
      text: string;
      fontSize: number;
      title: string;
      folds: number[];
      outline: boolean;
      tasks: Partial<TasksState> | undefined;
      swim: boolean;
      hiddenText: boolean;
      mermaid: string;
    }
  | { type: 'update'; text: string; own: boolean }
  | { type: 'names'; names: string[]; markdown: boolean }
  | { type: 'reveal'; sub?: string; line?: number }
  | { type: 'embedded'; name: string; text: string | null; board?: boolean; base?: boolean }
  | { type: 'pasted'; name: string; link: string }
  | { type: 'resolved'; name: string; src: string }
  | { type: 'font'; fontSize: number }
  | { type: 'hiddenText'; on: boolean }
  | { type: 'insert'; text: string }
  | { type: 'baseResult'; id: string; result?: import('./core/bases/run.mjs').BaseResult; error?: string;
      tooComplex?: boolean };

/** The message handlers of a webview, by message type. */
type MessageHandlers<M extends { type: string } = ToHost> = {
  [T in M['type']]?: (message: Extract<M, { type: T }>) => unknown;
};

/**
 * A value of a Bases expression: text, number, boolean, null, list, object, or one of the classes of types.mjs.
 * The interpreter tells them apart at run time with `typeOf`, so this is the one place where the checker is told to
 * trust the code.
 */
type BValue = any;

/** What an evaluation needs: the note, the view's budgets and the lookups. `arm` fills in the budgets. */
interface EvalContext {
  note: import('./core/bases/note.mjs').BaseNote;
  thisNote: import('./core/bases/note.mjs').BaseNote | null;
  now: number;
  formulas: Record<string, string>;
  cache: Map<string, BValue>;
  find(name: string, from?: string): import('./core/bases/note.mjs').BaseNote | null;
  /** Steps left for the whole view. */
  total?: { left: number };
  /** Wall clock time (ms) at which the view is out of time. */
  deadline?: number;
  beat?: number;
  /** Steps left for this evaluation. */
  step?: { left: number };
  tick?: () => void;
}

/**
 * A hidden run of characters in a text; `from` and `len` are UTF-16 units. `text` is what the run spells, if
 * anything.
 */
interface HiddenRun {
  from: number;
  len: number;
  code: string;
  name: string;
  text?: string;
}

/** A hidden run as a position: `line` and `ch` are 0-based. */
interface HiddenFinding {
  line: number;
  ch: number;
  len: number;
  code: string;
  name: string;
  text?: string;
}

/** A difference between two texts: lines [oldFrom, oldFrom + oldLines.length) became [fromLine, toLine). */
interface Hunk {
  fromLine: number;
  toLine: number;
  oldFrom: number;
  oldLines: string[];
  newLines: string[];
}

/** A row of the swimlane view: the cards of each list that carry the row's tag. */
interface SwimRow {
  key: string;
  label: string;
  tag: string;
  cells: Card[][];
}

/** An internal link in a text; `from` and `to` span the file part as written. */
interface LinkTarget {
  md: boolean;
  embed: boolean;
  path: string;
  raw: string;
  from: number;
  to: number;
  index: number;
}

/** What a formatting command does: the changes, and the selection after them. */
interface SelectionEdit {
  changes: Change[];
  from: number;
  to: number;
}

/**
 * One hit the vault search can find: a note, a heading (`line` 0-based) or a card (with its `lane`). `_t` and `_p`
 * cache lowercase forms.
 */
interface SearchEntry {
  kind: string;
  title: string;
  path: string;
  line: number;
  lane?: string;
  _t?: string;
  _p?: string;
}

/** An ATX heading of a note; `line` is 1-based. */
interface Heading {
  level: number;
  text: string;
  line: number;
}

/** A heading with the deeper headings under it. */
interface OutlineNode extends Heading {
  children: OutlineNode[];
}

/** The JSON in the `%% kanban:settings` block of a board. The file is untrusted, so only these keys are known. */
interface KanbanSettings {
  'complete-lists'?: string[];
  /** One flag per list, in board order. */
  'list-collapse'?: boolean[];
  /** How a tag looks on a card; the file may hold any object here. */
  'tag-colors'?: { tagKey?: string; color?: string; backgroundColor?: string }[];
  'new-card-insertion-method'?: string;
  'kanban-plugin'?: string;
  [key: string]: unknown;
}

/** A front matter value: a scalar, or a list of scalars. */
type PropScalar = string | number | boolean | null;
type PropValue = PropScalar | PropScalar[];

/** The arguments of an MCP tool call. The server does not check them against the input schema. */
type ToolArgs = Record<string, unknown>;

/** An MCP tool: its listing, and the function behind it. */
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: object;
  run(root: string, args: ToolArgs): Record<string, unknown>;
}

/** The arguments of the board tools; each is checked by the tool that uses it. */
interface CardArgs {
  board?: unknown;
  list?: unknown;
  card?: unknown;
  card_index?: unknown;
  to_list?: unknown;
  position?: unknown;
  done?: unknown;
  subtask?: unknown;
  date?: string | null;
  time?: string;
  text?: unknown;
}

/**
 * One file of an edit for `commit`: the whole text before and after, null for a new (before) or deleted (after)
 * file.
 */
interface Op {
  path: string;
  abs: string;
  /** The vault folder, when the path was checked against it. */
  root?: string;
  before: string | null;
  after: string | null;
}

/** What a person sees of one file of a proposal. */
interface ProposalChange {
  path: string;
  op: 'create' | 'edit' | 'delete';
  /** First changed line, 1-based. */
  start: number;
  added: number;
  removed: number;
  before: string;
  after: string;
}

/** An edit waiting for a person's answer, as written to the approvals folder. */
interface Proposal {
  id: string;
  tool: string;
  vault: string;
  summary: string;
  created: number;
  timeoutMs: number;
  /** True when a side was too long to show; such a proposal is never approved. */
  cut?: boolean;
  changes: ProposalChange[];
}

/** A note found by a tool: vault path, absolute path, and the `#heading` part of the reference ('' when none). */
interface NoteRef {
  path: string;
  abs: string;
  sub: string;
}

// Set by dist/mermaid.js once it has loaded (only in notes that have a mermaid block).
interface Window {
  gemdMermaid?: (id: string, source: string, dark: boolean) => Promise<string>;
}
