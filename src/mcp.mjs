// The Gemd MCP server: JSON-RPC 2.0 over stdio, one message per line.
// Dual-era: modern clients (2026-07-28) send the version in every request's `_meta` and may call
// `server/discover`; legacy clients (2025-11-25 and earlier) open with `initialize`.
import { createInterface } from 'node:readline';
import { TOOLS, ToolError } from './mcp-tools.mjs';

export const MODERN = '2026-07-28';
export const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const VERSIONS = [MODERN, ...LEGACY];
const PV = 'io.modelcontextprotocol/protocolVersion', CAPS = 'io.modelcontextprotocol/clientCapabilities';

const INSTRUCTIONS = 'Tools for an Obsidian vault opened in Gemd. Paths are relative to the vault root with "/"; a bare note name works like an Obsidian [[link]]. '
  + 'Change Kanban boards only with add_card, move_card and set_card_done: they write just the card lines and keep the file format. Call read_board first to see list titles and card indexes.';

export function createServer(root, version = '0.0.0') {
  const info = { name: 'gemd', title: 'Gemd vault', version };
  let legacy = null; // the version agreed by `initialize`, for this process
  const tools = TOOLS.map(({ run, ...t }) => t);

  const call = params => {
    const tool = TOOLS.find(t => t.name === params?.name);
    if (!tool) return { error: { code: -32602, message: `Unknown tool: ${params?.name}` } };
    let data;
    try { data = tool.run(root, params.arguments || {}); } catch (e) {
      return { result: { content: [{ type: 'text', text: e instanceof ToolError ? e.message : `Error: ${e.message}` }], isError: true } };
    }
    // A note reads best as itself; everything else as JSON, also given as structured content.
    const text = tool.name === 'read_note' ? data.content : JSON.stringify(data);
    return { result: { content: [{ type: 'text', text }], structuredContent: data, isError: false } };
  };

  // One request or notification in, its response (or null) out.
  function handle(msg) {
    const id = msg?.id;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
      return { jsonrpc: '2.0', id: id ?? null, error: { code: -32600, message: 'Invalid request' } };
    }
    if (id === undefined || id === null) return null; // notifications need no answer
    const reply = r => ({ jsonrpc: '2.0', id, ...r });
    const { method, params } = msg;
    if (method === 'initialize') {
      legacy = LEGACY.includes(params?.protocolVersion) ? params.protocolVersion : LEGACY[0];
      return reply({ result: { protocolVersion: legacy, capabilities: { tools: {} }, serverInfo: info, instructions: INSTRUCTIONS } });
    }
    const meta = params?._meta || {}, asked = meta[PV];
    if (asked !== undefined && !VERSIONS.includes(asked)) {
      return reply({ error: { code: -32022, message: 'Unsupported protocol version', data: { supported: VERSIONS, requested: asked } } });
    }
    const modern = asked === MODERN;
    if (!modern && !legacy && !asked && method !== 'ping') {
      return reply({ error: { code: -32602, message: `Missing _meta "${PV}". Supported versions: ${VERSIONS.join(', ')}; or send initialize first.` } });
    }
    if (modern && !meta[CAPS]) return reply({ error: { code: -32602, message: `Missing _meta "${CAPS}"` } });
    const done = r => {
      if (!r.result || !modern) return reply(r);
      return reply({ result: { resultType: 'complete', ...r.result, _meta: { 'io.modelcontextprotocol/serverInfo': info } } });
    };
    if (method === 'server/discover') return done({ result: { supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: INSTRUCTIONS } });
    if (method === 'ping') return done({ result: {} });
    if (method === 'tools/list') return done({ result: { tools } });
    if (method === 'tools/call') return done(call(params));
    return reply({ error: { code: -32601, message: `Method not found: ${method}` } });
  }

  return { handle };
}

// Read messages from `input` line by line and write each answer as one line to `output`. Logs go to stderr only.
export function serve(root, version, input = process.stdin, output = process.stdout) {
  const { handle } = createServer(root, version);
  const send = m => output.write(JSON.stringify(m) + '\n');
  const lines = createInterface({ input, crlfDelay: Infinity });
  lines.on('line', line => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch { return send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    try {
      if (Array.isArray(msg)) { const out = msg.map(handle).filter(Boolean); if (out.length) send(out); }
      else { const out = handle(msg); if (out) send(out); }
    } catch (e) {
      process.stderr.write(`gemd mcp: ${e.stack || e}\n`);
      if (msg?.id != null) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } });
    }
  });
  return lines;
}
