---
id: 20261216-144103
status: active
date: 2026-12-16
topic: development
origin: session f4dc8cb2 #48
---
# The development window opens through a workspace file, with what to test already open from `.claude/manual-test.json`

The development window opens the repository through `.vscode/dev.code-workspace`, from
F5 and from Claude's `code --new-window --extensionDevelopmentPath=REPO
REPO/.vscode/dev.code-workspace` alike, so it has the project as its folder: HITM
starts on its own, and the Explorer and search work.

For a test by hand (`/manual-test`), Claude writes `.claude/manual-test.json`, which
git ignores: the files to open, each at a line and column, and the sessions to open
read-only, each at a message. A development build opens them when it starts, the
first file in front; a normal build never reads the file. When the file changes, the
window reloads, so a fix comes up with the same tabs; `{"close": true}` closes the
window when the test is over. While the window is open, `.claude/manual-test.window`
holds its extension host's process id, so Claude knows whether to start a window or
rewrite the setup.

## Why
VS Code will not open a folder already open in another window, but it does open a
workspace file that names it. Some checks need a person (a card, a colour, a panel
drawn again), so Claude leaves the person only those: what to test is already open.
Past sessions are used rather than new messages, so a test costs no turn.

Written from DESIGN.md, where it was settled in commit 008301f (P95).
