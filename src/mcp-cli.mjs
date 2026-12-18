// Entry of dist/mcp.js: `node dist/mcp.js <vault>` (or GEMD_VAULT, else the current folder).
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from './mcp.mjs';

const root = resolve(process.argv[2] || process.env.GEMD_VAULT || process.cwd());
let ok = false;
try { ok = statSync(root).isDirectory(); } catch { /* reported below */ }
if (!ok) {
  process.stderr.write(`gemd mcp: vault folder not found: ${root}\nUsage: node mcp.js <vault folder>\n`);
  process.exit(1);
}
// eslint-disable-next-line no-undef
serve(root, typeof GEMD_VERSION === 'string' ? GEMD_VERSION : '0.0.0');
