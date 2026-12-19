// @ts-check
// What "Gemd: Copy MCP Setup" gives: the Claude Code command line and the Cursor mcp.json snippet.
// Each path is quoted for the shell the user pastes into, so a folder name can never run as a command.
// POSIX: single quotes, a quote inside becomes '\''. Windows: double quotes, and no command at all
// when a path holds a character cmd or PowerShell would still read (claude is then null).
// A control character in a folder name could end the paste in a terminal and run what follows.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1F\x7F-\x9F]/;
const posix = s => `'${s.replace(/'/g, `'\\''`)}'`;
const windows = s => (/["%!^&|<>`$\r\n\0]/.test(s) ? null : `"${s}"`);

/**
 * @param {string} script
 * @param {string} vault
 * @param {boolean} [win]
 * @returns {{ claude: string; cursor: string; claudeApprove: string; cursorApprove: string; }}
 */
export function mcpSetup(script, vault, win = process.platform === 'win32') {
  const q = win ? windows : posix;
  const [a, b] = [q(script), q(vault)];
  const claude = a && b && !CONTROL.test(script + vault) ? `claude mcp add gemd -- node ${a} ${b}` : null;
  const cursor = JSON.stringify({ mcpServers: { gemd: { command: 'node', args: [script, vault] } } }, null, 2);
  const claudeApprove = claude && `${claude} --approve`;
  const cursorApprove = JSON.stringify(
    { mcpServers: { gemd: { command: 'node', args: [script, vault, '--approve'] } } },
    null,
    2,
  );
  return { claude, cursor, claudeApprove, cursorApprove };
}

/**
 * The text of the setup tab.
 * @param {ReturnType<typeof mcpSetup>} options
 * @returns {string}
 */
export const setupDoc = ({
  claude,
  cursor,
  claudeApprove,
  cursorApprove,
}) => `// Gemd MCP server: lets AI agents search, read and edit the Markdown notes and Kanban boards of this vault safely.
// VS Code agent mode finds it on its own (MCP: List Servers shows "Gemd vault").
//
// Claude Code (on the clipboard when shown), run once in a terminal:
//   ${claude ?? '(not shown: the folder path has characters a shell would run; add the server by hand with the paths below)'}
//
// Cursor: put this in .cursor/mcp.json in the vault folder, or in ~/.cursor/mcp.json for every project:
${cursor}
//
// Optional: ask me before every agent edit. Add --approve; each write then waits for your Approve or Reject
// in a notification (Show diff opens the change). This needs a VS Code window with Gemd open on this vault.
// Claude Code:
//   ${claudeApprove ?? '(not shown, see above)'}
// Cursor:
${cursorApprove.replace(/^/gm, '// ')}
`;
