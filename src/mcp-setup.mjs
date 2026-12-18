// What "Gemd: Copy MCP Setup" gives: the Claude Code command line and the Cursor mcp.json snippet.
// Each path is quoted for the shell the user pastes into, so a folder name can never run as a command.
// POSIX: single quotes, a quote inside becomes '\''. Windows: double quotes, and no command at all
// when a path holds a character cmd or PowerShell would still read (claude is then null).
const posix = s => `'${s.replace(/'/g, `'\\''`)}'`;
const windows = s => (/["%!^&|<>`$\r\n\0]/.test(s) ? null : `"${s}"`);

export function mcpSetup(script, vault, win = process.platform === 'win32') {
  const q = win ? windows : posix;
  const [a, b] = [q(script), q(vault)];
  const claude = a && b && !/[\r\n\0]/.test(script + vault) ? `claude mcp add gemd -- node ${a} ${b}` : null;
  const cursor = JSON.stringify({ mcpServers: { gemd: { command: 'node', args: [script, vault] } } }, null, 2);
  return { claude, cursor };
}

// The text of the setup tab.
export const setupDoc = ({ claude, cursor }) => `// Gemd MCP server: lets AI agents search this vault and edit its Kanban boards safely.
// VS Code agent mode finds it on its own (MCP: List Servers shows "Gemd vault").
//
// Claude Code (on the clipboard when shown), run once in a terminal:
//   ${claude ?? '(not shown: the folder path has characters a shell would run; add the server by hand with the paths below)'}
//
// Cursor: put this in .cursor/mcp.json in the vault folder, or in ~/.cursor/mcp.json for every project:
${cursor}
`;
