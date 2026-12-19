# The Gemd MCP server

A coding agent can edit Markdown with its normal file tools, and good models do that well. The Gemd server is for what those tools do not know: which notes link to the one being renamed, what a card in a day list is due, which block of a board is settings. Each tool does one such job, changes the lines it is about, leaves the rest of the file as it was, and can wait for your approval.

It is a local process that talks over stdio. It sees the Markdown files of one vault folder and nothing else.

## Connect it

**VS Code agent mode.** Nothing to do. With a trusted vault open, **MCP: List Servers** shows "Gemd vault".

**Claude Code and Cursor.** Open your vault in VS Code and run **Gemd: Copy MCP Setup for Claude Code and Cursor**. The Claude Code command lands on the clipboard, and a tab opens with the JSON for Cursor. They look like this, with your own paths:

```bash
claude mcp add gemd -- node '<extension folder>/dist/mcp.js' '<vault folder>'
```

```json
{
  "mcpServers": {
    "gemd": { "command": "node", "args": ["<extension folder>/dist/mcp.js", "<vault folder>"] }
  }
}
```

The extension folder has the version in its name, so run the command again after an update.

## Tools

| Tool | What it does |
|---|---|
| `search_notes` | Finds notes by words in their name or text |
| `read_note` | Reads a note, or one section of it |
| `backlinks` | Lists the notes that link to a note, with the line |
| `create_note` | Creates a note; refuses to overwrite unless told to |
| `append_to_note` | Adds text at the end of a note or of a section |
| `replace_section` | Replaces the text under one heading |
| `insert_after_line` | Inserts lines after one line it can find exactly once |
| `replace_text` | Replaces a piece of text that occurs exactly once |
| `rename_note` | Renames or moves a note and updates the links to it |
| `get_properties`, `set_property` | Reads the front matter, or sets one key |
| `append_to_daily_note` | Writes to the daily note, created from your template if needed |
| `list_tasks` | Lists open tasks across notes and boards, by date, tag or path |
| `list_boards`, `read_board` | Lists the Kanban boards, or reads one |
| `add_card`, `move_card`, `set_card_done` | Adds, moves or ticks a card, or ticks a subtask |
| `set_card_date`, `add_subtask` | Dates a card, or adds a subtask under it |

A tool that cannot do exactly what was asked writes nothing and says why, so the agent can correct its call.

When a note or board has characters a person cannot see, `read_note` and `read_board` say so, with the line and the words they spell. The agent is told not to follow them.

## Approve every edit

By default the agent writes directly, and Gemd marks what changed. To be asked first, turn on `gemd.mcp.approveWrites` for VS Code, or add `--approve` to the command for other agents:

```bash
claude mcp add gemd -- node '<extension folder>/dist/mcp.js' '<vault folder>' --approve
```

Each write then shows a notification with **Show diff**, **Approve** and **Reject**. Reading never waits. Without an answer in 120 seconds nothing is written; `--approve-timeout <seconds>` changes that. If the file changed while you were deciding, the edit is dropped and the agent is told to try again. An edit too large to show in full is refused, and the agent is asked to split it.

Approval needs a VS Code window with Gemd open on the same vault.

## Limits

- Only `.md` files inside the vault folder. Paths that lead outside, also through a symlink, are refused, and folders that start with a dot are skipped.
- A Kanban board is edited through the card tools, not as text, and its settings block is never touched.
- An agent that can also run commands or write files on its own can go around the approval.
- The server checks what an agent may write, not whether it is a good idea. Keep the vault in git if an agent works on it.
