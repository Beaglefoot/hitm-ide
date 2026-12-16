---
id: 20261216-143746
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #23
---
# A file name several lexers claim is settled in `.gitattributes`, and the editor asks which when the answer matters

Some file names are claimed by several Pygments lexers (`.fs`: F# or Forth; `.m`,
`.pl`, `.v`). The file's `linguist-language` in `.gitattributes` picks one; else, for
an open file, the editor's language id; else Pygments' guess. When no attribute chose
and the candidates read the file's comments differently (`.h`, C or Objective-C, reads
alike and is never asked about), the terms server asks on opening such a file: `Which
language are *.fs files in this project? The answer goes in .gitattributes.`, with the
candidates, the editor's first, and **Not now**. It asks with a notification, once a
session per name, and also on the file: an information diagnostic on its first line
whose quick fixes are the answers (**Read \*.fs files as F#**, …, **Not now**), kept
until answered or answered Not now for the session. The answer is saved by `terms
language '*.fs' F#` as `*.fs linguist-language=F#`, so the index and every editor read
such files alike; `terms index` lists the names it guessed and the line that settles
each.

## Why
`.gitattributes` is the team's own file, which GitHub's Linguist already reads, so one
answer serves every clone and editor. Asking only when the candidates read comments
differently spares a question that changes nothing. VS Code hides a notification after
a few seconds and lets no extension keep one, so the question also sits on the file.

Written from DESIGN.md, where it was settled in session 4bc3f1d6 (#7, #8), and built in
commit dce6340.
