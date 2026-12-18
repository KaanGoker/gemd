# Byte-safety tests

Gemd's core promise is that it only writes what you changed. That promise is now tested on a set of real-world Markdown files: every edit (moving cards, sorting, ticking, renaming links, dates) is checked to touch only the bytes it should, and random edits are checked to never lose or add a byte elsewhere. The tests run on Windows, macOS and Linux.

## Try it

1. Click **Open Byte Safety.md**.
2. Change one word.
3. Use **Open as Text** in the editor title bar: the odd spacing, the tab and the different bullet marks are all still there.
