---
id: 20261208-160149
status: replaced by 20261221-091337
date: 2026-11-30
topic: index
---
# The indexer runs glossary sync and shows its conflicts as diagnostics

Once a glossary sync has run, `terms index` runs it again when `GLOSSARY.md` or
`terms.json` changed since the last index. The conflicts it leaves, or why it could not
run, are kept in the index with each way to settle them, in the tool's words. The
editor shows them as diagnostics on the glossary's entries (a conflict with no entry
there, or a sync that could not run, on the first line). Each way to settle a conflict
is a quick fix that runs `terms glossary sync --take terms|glossary TERM`.

## Why
An edit made by hand reaches the list without anyone running `terms`. As diagnostics,
the Problems panel counts them and no status bar item is needed.
