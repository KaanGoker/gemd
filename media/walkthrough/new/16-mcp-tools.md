# New MCP tools for agents

Gemd's MCP server now has 20 tools. Agents can create notes, append to a note, replace one section, insert after a line, replace a piece of text, rename a note with every link updated, read and set properties, list tasks with due dates, set a card date, add a subtask and write to the daily note.

Each write changes only the bytes it needs, keeps line endings, and refuses paths outside the vault, files that are not Markdown and the Kanban settings block.

## Try it

1. Click **Copy MCP Setup** and add the server to your agent.
2. Ask your agent to "add a Wind section to Research.md".
3. Ask it to "rename Estimates to Numbers": every link to it follows.
