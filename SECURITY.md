# Security

## Supported versions

Security fixes go into the latest release. Please update before you report a problem.

| Version | Supported |
|---|---|
| Latest release | Yes |
| Older releases | No |

## Report a vulnerability

Please report it privately on GitHub: open the [Security tab](https://github.com/KaanGoker/gemd/security) of the repository and choose **Report a vulnerability**. Do not open a public issue for it.

Helpful in a report: the Gemd and VS Code versions, your operating system, a small note or vault that shows the problem, and what an attacker gains from it.

## What Gemd trusts

Gemd treats the content of a vault as untrusted: notes, boards, `.base` files, file names, links, front matter and the files in `.obsidian`. It also does not trust the input of an AI agent that uses its MCP server. It trusts you, VS Code and your own user account on the machine.

- **Notes are text, not code.** HTML in a note is shown as text. The editor pages run only Gemd's own script, held to a strict Content Security Policy.
- **Links.** Only `http`, `https` and `mailto` links leave VS Code, and only when you click them.
- **Bases.** Formulas run in Gemd's own small interpreter, in a separate thread that is stopped when it takes too long.
- **Restricted Mode.** In a folder you do not trust, notes, boards and bases still open and can be edited. Images from the web do not load, the MCP server is not offered to agents, and the folder's own values for the agent approval and hidden text settings are ignored.

## What Gemd reads and writes

- **Reads:** the files of the folder you open, and these settings of the vault: `app.json`, `daily-notes.json` and `templates.json` in `.obsidian`.
- **Writes in the vault:** the notes and boards you edit, notes and folders you create, pasted images, and links in other notes when you rename a file. Edits you make in Gemd save by themselves.
- **Writes in workspace settings:** which editor opens `.md` and `.base` files, when you say yes to opening notes with Gemd.
- **Writes outside the vault:** view settings such as folded headings and the demo vault, both in VS Code's own storage, and the approval folder described below.

## The MCP server

The MCP server lets an AI agent read and edit the notes of one vault. It talks only to the program that started it, over standard input and output, and opens no port.

- It reads and writes only `.md` files inside the vault, plus the `.obsidian` settings above, which it only reads. Paths and symlinks that lead out of the vault are refused.
- What the agent reads goes to the agent, and from there to whatever service the agent uses. Gemd has no control over that.
- With `gemd.mcp.approveWrites` (or `--approve`), each edit waits until you approve it in VS Code. While it waits, the changed text sits in `~/.gemd/approvals`, in a folder and files that only your user account can open on macOS and Linux. On Windows the folder is protected by your user profile.
- The approval guards edits made through Gemd's tools. An agent that can also run commands or write files on your machine can go around it.

## Network and telemetry

Gemd has no telemetry, and its code makes no network requests. There are two cases where something is loaded or opened from the web:

- A note in a trusted folder that embeds an image with an `https` address loads that image, like a web page does. The server of that image can see that it was loaded.
- A web or mail link you click opens in your browser or mail program.

Base covers with a web address are never loaded.
