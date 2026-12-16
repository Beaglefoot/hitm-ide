---
id: 20261216-143145
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #14
---
# `@` completes files, folders and the conversation's references in one list, ranked by key and name

`@`, at the start of the composer or after a space, lists in one list, best match
first: files, folders, decisions, terms, tickets, messages and side discussions. A file
inserts `@path` (quoted when it has a space), which Claude Code expands into the file
as in the CLI. A folder inserts `@dir/` and goes on to list what is in it. A reference
inserts its `[[…]]` form: `[[D3]]`, `[[M5]]`, `[[S1]]`; a settled term by name
(`[[hover card]]`), an open one by number (`[[T6]]`). A ticket inserts its key.

The files are the project's git file list (tracked and untracked, not ignored), as for
file links; outside git, `@` offers no files. A match in a file's name comes before one
in its path, and letters typed with gaps match only within the name. A reference
matches by its key (D3, PLT-12), and a term by its name and retired words; the text of
a question, message or passage counts only where the typed letters appear together,
and below a key. With nothing typed after `@`: open decisions and terms and the last
five messages, then the top level of the project, then the rest.

While the `@` or `/` list shows, Up and Down move in it, and so do Ctrl+N and Ctrl+P,
Ctrl on every platform. Enter and Tab take a row, and a click takes one. Esc closes it
without stopping Claude, and it stays closed until the next `@` or `/`. Side
discussions get the same lists.

## Why
One list means the user need not say what kind of thing they want before typing.
`@path` is what Claude Code already reads, so a file comes along as in the CLI, and a
reference goes in in its short form, which Claude reads as the panel does. Letters
with gaps match nearly anything across a whole path, so they count only within a name.
Ctrl+N and Ctrl+P are the keys of Emacs and shells; Ctrl on every platform keeps Cmd+N
and Cmd+P for their own meaning on macOS. Closing the list must not also stop the turn,
which Esc does otherwise (ADR 20261208-160130).

Written from DESIGN.md, where it was settled in session 2c8b5e5c (#1–#4), and built in
commit 0a2220d (P54).
