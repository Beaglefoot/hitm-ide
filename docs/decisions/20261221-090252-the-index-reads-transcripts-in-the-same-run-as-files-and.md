---
id: 20261221-090252
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #7
---
# The index reads transcripts in the same run as files, and keeps both in .claude/hitm/index.json

The index reads the project's transcripts in the same run as its files, and keeps
what its providers find in one cache file, `.claude/hitm/index.json`: a `sessions`
part beside `files`. The file stays local and out of git. `terms where`, and anything
else that reads the index, gets the places in files and in conversations from it. The
term list (`.claude/terms.json`) and the ticket records (`.claude/tickets/`) stay
where they are.

## Why
One run, one cache file and one rule for starting over, with no new storage code: the
places are small (about 80 bytes each; this project's 810 come to about 65 KB), and
the file is already loaded whole for the files part. A database (SQLite) was weighed
and pays only if this file grows to several MB, which the files part would reach
first, at repo scale (P77). The file is no longer the term list's alone, so it is not
named after `terms`; `.claude/` is Claude Code's own folder, where a plain name such as
`index.json` could one day collide with a file of its own, so the index lives under a
folder named after the product, as the origin archive does in `~/.claude/hitm/`. The
term list and the ticket records are shared in git and named in teammates' setups, so
moving them would cost more than it gains.
