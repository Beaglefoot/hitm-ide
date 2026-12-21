---
id: 20261221-091337
status: active
date: 2026-12-21
topic: terms
origin: session 3f45737e #11
---
# Glossary sync runs as the terms provider's step after each index run, and its conflicts are kept in its part of the index

Once a glossary sync has run, the terms provider runs it again after each index run
(`places index`) in which `GLOSSARY.md` or `terms.json` changed since the last. The
conflicts it leaves, or why it could not run, are kept in the terms provider's part of
the index with each way to settle them, in the tool's words. The editor shows them as
diagnostics on the glossary's entries (a conflict with no entry there, or a sync that
could not run, on the first line). Each way to settle a conflict is a quick fix that
runs `terms glossary sync --take terms|glossary TERM`.

## Why
An edit made by hand reaches the list without anyone running `terms`. As diagnostics,
the Problems panel counts them and no status bar item is needed. The indexer knows
nothing of glossaries; the step belongs to the provider whose list the glossary
mirrors, and runs wherever the index is brought up to date.
