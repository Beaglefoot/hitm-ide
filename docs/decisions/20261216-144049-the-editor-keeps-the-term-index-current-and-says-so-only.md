---
id: 20261216-144049
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #36
---
# The editor keeps the term index current, and says so only when a run takes over a second

The editor runs `terms index` when a panel opens the project and again when a file of
it or the term list changes, one run at a time. A status bar item shows "Indexing
terms" only while a run takes longer than a second.

## Why
Cards, counts and Find references read the index, so it is kept current without the
user asking. One run at a time keeps runs from fighting over the cache. A short run
is not worth the user's eye; a long one explains why a count lags.

Written from DESIGN.md, where it was settled in commit cb279d0.

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #17

The editor runs `places index`, which keeps the project's index since the indexer
became a tool of its own, where this decision says `terms index`. Everything else
stands: when it runs, that it reads only what changed, and that it says so only when a
run takes over a second.

## Why
The index moved out of `terms` into `places`, with term words as its terms provider;
the editor runs the tool that keeps it.

## Amended 2026-12-21

origin: session 3f45737e-704c-49fa-9c8c-fde22aa62ec9 #24

The editor keeps the index current from the window's start, in a project with a term
list, not only once a panel opens the project: the glossary's conflicts show as
diagnostics, and the cards' counts follow changes made outside the editor, with no
panel open. A panel opening the same project starts nothing more.

## Why
Opening `GLOSSARY.md` without a panel showed none of its conflicts, and a card's
count stayed behind a change made by git or by Claude in a terminal. What the index
keeps belongs to the project, not to the conversation panel.
