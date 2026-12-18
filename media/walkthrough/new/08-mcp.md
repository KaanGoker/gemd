# The Gemd MCP server for agents

Gemd ships a small MCP server, so an AI agent can work with your vault the safe way: read a note, find notes and backlinks, list a board, and add, move or tick cards. Its edits go through the same byte-exact code as the editor, so an agent never rewrites a whole file.

VS Code agent mode finds the server by itself. For Claude Code and Cursor, **Copy MCP Setup** puts the Claude Code command on the clipboard and opens the Cursor setup in a new tab.

## Try it

1. Click **Copy MCP Setup**.
2. Paste the command into a terminal in your vault to add the server to Claude Code, or copy the JSON from the new tab into Cursor's MCP settings.
3. Ask your agent to "list the cards on Boards/Tasks.md".
