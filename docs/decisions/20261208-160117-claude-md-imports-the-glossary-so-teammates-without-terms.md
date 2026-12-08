---
id: 20261208-160117
status: active
date: 2026-11-06
topic: terms
---
# `CLAUDE.md` imports the glossary, so teammates without `terms` get the terms

Teammates without the `terms` tool get the terms through the project `CLAUDE.md`, which
imports `GLOSSARY.md`, and `AGENTS.md`, which points to it. To change a term they edit
`GLOSSARY.md`, and the next glossary sync takes it into the list.

`terms` adds the import when the project first has a glossary it keeps: the glossary
sync that creates the file, or `terms glossary analyze` adopting a team's glossary (not
relearning the style of one already adopted). It adds `@` and the glossary's path when
neither `CLAUDE.md` nor `.claude/CLAUDE.md` imports it, making `CLAUDE.md` when the
project has none, and a line pointing to the glossary to an `AGENTS.md` that exists,
since that file cannot import; it never makes one. Later syncs, which the indexer runs
on every change, leave both files alone, so an import someone took out stays out.

The SessionStart hook still gives Claude the settled terms when `CLAUDE.md` imports the
glossary.

## Why
Plain files first: any agent session sees the terms, with or without HITM. The hook
stays because its list always has the retired words, which the Stop hook checks
replies for, and the open entries, while a team's glossary may have no place for
retired words.
