# Contributing

Bug reports, ideas and pull requests are welcome. For anything larger than a fix, please open an issue first, so nobody builds something that does not fit.

## Set up

You need Node.js 22 or newer and VS Code 1.90 or newer.

```bash
git clone https://github.com/KaanGoker/gemd
cd gemd
npm ci
npm run package
code --install-extension gemd-notes-*.vsix
```

Reload the window after each install. On Windows, run the scripts from Git Bash.

## Before a pull request

```bash
npm run lint
npm run typecheck
npm test
```

CI runs the same three on Linux, Windows and macOS. Two longer runs help when you touch the board code:

```bash
GEMD_RUNS=3000 npm test                  # more random edit sequences
GEMD_BOARD="path/to/board.md" npm test   # also checks a board of your own (it is only read)
```

## Rules of the code

- **Edit lines, never files.** A change goes out as the smallest text range. If a feature needs to parse a note and write it back, it needs another design.
- **Logic goes in `src/core`.** It has no VS Code and no DOM, so it can be tested directly. Host and webview files stay thin.
- **A vault is untrusted input.** Escape text before it reaches HTML, keep paths inside the vault, and avoid regular expressions that can backtrack on long lines.
- **One job per file,** with a short comment at the top that says which.
- **Test first for a bug.** A file that breaks Gemd is the best report; a small version of it belongs in `test/corpus`.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the map.

## Security

Please do not open a public issue for a security problem. [SECURITY.md](SECURITY.md) says how to report it.
