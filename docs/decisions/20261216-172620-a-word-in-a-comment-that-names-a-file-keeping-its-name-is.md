---
id: 20261216-172620
status: active
date: 2026-12-16
topic: terms
origin: session 7ebbc044 #9
---
# A word in a comment that names a file keeping its name is not renamed

When a term rename writes a code name in a comment, a word that names a project
file or folder (`hoverCards.ts`, `src/hover-card/`) is left as it is if that file
keeps its name, as when its new name is taken. A word that names a file the rename
moves is renamed with it.

## Why
The comment names a file; renamed, it would name one that does not exist, or the
wrong one (`infoCards.ts`, the file that took the name). Following the file keeps
the comment true either way.
