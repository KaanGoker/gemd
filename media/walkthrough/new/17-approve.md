# Approve agent edits

Turn on **gemd.mcp.approveWrites** (or start the server with `--approve`) and every write an agent makes through Gemd waits for you. A notification says what the agent wants to change, with **Show diff**, **Approve** and **Reject**. Nothing is written until you approve.

It is off by default and takes effect when the MCP server restarts.

## Try it

1. Click **Open the setting** and tick it.
2. Restart the Gemd MCP server, then ask your agent to add a card.
3. Click **Show diff**, look at the change, then **Approve**.
