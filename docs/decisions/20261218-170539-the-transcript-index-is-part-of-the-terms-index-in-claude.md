---
id: 20261218-170539
status: replaced by 20261221-090252
date: 2026-12-18
topic: index
origin: session 89bafd51 #1
---
# The transcript index is part of the terms index, in .claude/terms.index.json

`terms index` reads the project's transcripts in the same run as its files, and keeps
what it finds in a `sessions` part of `.claude/terms.index.json`, beside `files`. The
file stays local and out of git, as it already is. `terms where`, and anything else
that reads the index, gets the places in conversations from the same file.

## Why
One run, one cache file and one rule for starting over, with no new storage code: the
places are small (about 80 bytes each; this project's 810 come to about 65 KB), and
the file is already loaded whole for the files part. A database (SQLite) was weighed
and pays only if this file grows to several MB, which the files part would reach
first, at repo scale (P77).
