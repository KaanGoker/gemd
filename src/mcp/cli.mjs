// @ts-check
// Entry of dist/mcp.js: `node dist/mcp.js <vault> [--approve] [--approve-timeout <seconds>]` (or GEMD_VAULT, else the
// current folder). --approve (or GEMD_APPROVE=1): every write waits for a person's decision, see mcp-commit.mjs.
import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from './server.mjs';
import { configure } from './commit.mjs';

const args = process.argv.slice(2),
  flag = n => args.includes(n);
const at = args.indexOf('--approve-timeout');
const seconds = at >= 0 ? Number(args[at + 1]) : Number(process.env.GEMD_APPROVE_TIMEOUT) || 120;
const positional = args.filter((a, i) => !a.startsWith('--') && !(at >= 0 && i === at + 1));
const root = resolve(positional[0] || process.env.GEMD_VAULT || process.cwd());
let ok = false;
try {
  ok = statSync(root).isDirectory();
} catch {
  /* reported below */
}
if (!ok) {
  process.stderr.write(
    `gemd mcp: vault folder not found: ${root}\nUsage: node mcp.js <vault folder> [--approve] [--approve-timeout <seconds>]\n`,
  );
  process.exit(1);
}
if (!(seconds > 0)) {
  process.stderr.write('gemd mcp: --approve-timeout needs a number of seconds.\n');
  process.exit(1);
}
// Anything but an empty value, 0, false or off asks for approval, so a typo or a setting that was not filled in never
// turns it off. GEMD_APPROVE_SETTING is the setting of the Claude Code plugin; either of the two is enough.
const asks = v => !/^(0|false|off)?$/i.test((v || '').trim());
const approve = flag('--approve') || asks(process.env.GEMD_APPROVE) || asks(process.env.GEMD_APPROVE_SETTING);
process.stderr.write(`gemd mcp: ${approve ? 'every write waits for approval in VS Code' : 'writes directly'}\n`);
configure({ root, approve, timeoutMs: seconds * 1000 });
// eslint-disable-next-line no-undef
serve(root, typeof GEMD_VERSION === 'string' ? GEMD_VERSION : '0.0.0');
