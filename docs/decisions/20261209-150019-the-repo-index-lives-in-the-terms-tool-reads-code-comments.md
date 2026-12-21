---
id: 20261209-150019
status: replaced by 20261221-090246
date: 2026-12-09
topic: index
origin: session 4bc3f1d6 #1
---
# The repo index lives in the `terms` tool, reads code comments as well as Markdown, and keeps a local cache

The repo index lives in the `terms` tool: `terms index` finds where the words of every
entry that is not dismissed appear, and `terms where "hover card"` (a number, a term or
any of its words) lists them as `path:line`, retired words flagged, so Claude asks it
instead of grepping. It reads the project's Markdown files as prose, as `terms check`
reads them, and the comments of its code files, as the editor's terms server reads
them: inside a comment as in Markdown, inline code a mention, and a code name
(`hoverCard`, `HOVER_CARD`) as the words it is made of. Longer words match first, so
`view` does not count inside `feature view`. `terms check` and the not-here marks read
a code file the same way, so the hover card's count, find references, `terms where`
and `terms check` agree on code as they do on Markdown.

The cache is local (`.claude/terms.index.json`, excluded from git, never committed):
each file keeps its size, time, hash and hits, so a run reads only the files that
changed, and a change to the entries' words starts it over. It replaces `terms check`
and `terms seen … @ file:line` for files in the project.

## Why
Claude and teammates get the index without the editor, and the matching rules exist
once. Code comments count because the editor already gives term words in comments
their cards, colours and diagnostics; while the index read Markdown only, the card's
count and find references left code out, `terms check` read a code file whole, and
`terms N` reported a not-here mark on a line that also holds code as no longer found.
The cache is rebuilt from the files, so it has no reason to be shared.
