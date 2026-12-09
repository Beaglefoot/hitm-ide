---
id: 20261208-160148
status: replaced by 20261209-150019
date: 2026-11-30
topic: index
---
# The repo index lives in the `terms` tool, with a local cache

The repo index lives in the `terms` tool: `terms index` finds where the words of every
entry that is not dismissed appear, and `terms where "hover card"` (a number, a term or
any of its words) lists them as `path:line`, retired words flagged, so Claude asks it
instead of grepping. It reads the project's Markdown files (tracked or not ignored,
from `git ls-files`), prose only, as `terms check` reads it. Longer words match first,
so `view` does not count inside `feature view`.

The cache is local (`.claude/terms.index.json`, excluded from git, never committed):
each file keeps its size, time, hash and hits, so a run reads only the files that
changed, and a change to the entries' words starts it over. It replaces `terms check`
and `terms seen … @ file:line` for files in the project.

## Why
Claude and teammates get the index without the editor, and the matching rules exist
once. The cache is rebuilt from the files, so it has no reason to be shared.
