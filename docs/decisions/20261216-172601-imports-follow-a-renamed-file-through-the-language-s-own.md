---
id: 20261216-172601
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #1
---
# Imports follow a renamed file through the language's own rename of an import of it, in the same preview

When a term rename moves a file, its imports follow through its language's own
rename: HITM asks the language to rename an import of the file (TypeScript's
rename on an import path, Python's on a module name) and adds the text edits it
gives to the same Refactor Preview, in their own group. A file nobody imports is
just moved. A language that has no such rename leaves its imports as they are, and
a message names them, so they can be updated by hand.

## Why
The language knows how its imports are written and resolved (extensions, path
aliases, packages); HITM does not. Asking it in the preview keeps the rename one
step, shown whole before Apply, instead of relying on the editor's own update after
a file is moved, which runs only for some languages, after the preview, and asks
again on its own.
