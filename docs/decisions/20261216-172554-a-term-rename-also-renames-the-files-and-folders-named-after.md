---
id: 20261216-172554
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #4
---
# A term rename also renames the files and folders named after the term, in each name's own style

A term rename (P97) also renames each file and folder whose name holds the term, in
the name's own style (`src/hoverCard.ts` → `src/infoCard.ts`, `src/hover-card/` →
`src/info-card/`, `hover_card.py` → `info_card.py`), extensions kept. The moves are
their own group of the one Refactor Preview, ticked, and are applied after every
text edit. A renamed folder is not moved as one: each of its files moves straight to
its final path, and the folder, emptied, is removed after Apply.

## Why
A file named after the old term is as much a leftover as a word in a document: it
keeps the retired name in every path, import and tab. Folders follow the same rule
as files, so `hover-card/index.ts` does not end up half renamed. VS Code's workspace
edit cannot rename a folder and a file inside it in one step (the file is copied
instead of moved), so each file moves to its final path; text edits come first so
each names a file where it still is.
