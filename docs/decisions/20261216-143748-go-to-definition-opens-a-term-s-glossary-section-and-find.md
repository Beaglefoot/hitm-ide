---
id: 20261216-143748
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #24
---
# Go to definition opens a term's glossary section, and Find references reads the index and the open files

Go to definition on a term opens its section in the glossary once a glossary sync has
run (the first heading that names the term, else the first line that does), and
otherwise its entry in `.claude/terms.json`. Find references lists every place the
entry's words appear: it brings the index up to date as `terms where` does, then reads
the files the index names and the open Markdown files, so unsaved edits count. Places
in conversations come with the transcript index (P39).

## Why
The glossary is where the team reads what a term means; without one, the term list is
the only definition. Find references lists what is on screen, unsaved edits included,
while the index spares reading the whole project on each call.

Written from DESIGN.md, where it was settled in session c7395c86 (#3), and built in
commit 5e71c45.
