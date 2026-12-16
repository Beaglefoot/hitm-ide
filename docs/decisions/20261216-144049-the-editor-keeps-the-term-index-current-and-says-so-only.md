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
