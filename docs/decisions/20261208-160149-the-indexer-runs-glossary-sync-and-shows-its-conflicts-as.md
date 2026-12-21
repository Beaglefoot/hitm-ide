---
id: 20261208-160149
status: active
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

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #11 and #16

The index is kept by `places`, and glossary sync is the terms provider's step there:
once a sync has run, every index run (`places index`, and `terms index` and
`terms where`, which run it) runs it again, before the provider reads, when
`GLOSSARY.md` or `terms.json` changed since the last. The conflicts it leaves, or why
it could not run, are kept in the terms provider's part of the index, where the editor
reads them for its diagnostics and quick fixes as before.

## Why
The indexer knows nothing of glossaries; the step belongs to the provider whose list
the glossary mirrors, and runs wherever the index is brought up to date. It runs
before the provider reads, so a sync that changes the list is indexed in the same
run.
