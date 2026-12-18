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

/** An MCP tool: its listing, and the function behind it. */
interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: object;
  annotations: object;
  run(root: string, args: any): any;
}
