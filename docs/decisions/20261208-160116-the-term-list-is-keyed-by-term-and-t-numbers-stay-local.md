---
id: 20261208-160116
status: active
date: 2026-11-06
topic: terms
---
# The term list is keyed by term, and T numbers stay local

The term list stays `.claude/terms.json`, the source that `terms` reads and writes:
entries keyed by their term (an open one by its recommendation), sorted, with no T
numbers and no sightings. The untracked `.claude/terms.local.json` holds this clone's
T numbers and the sightings from conversations; the
[index](../../DESIGN.md#index-and-navigation) keeps where words appear in files. An
entry new to a clone, from a teammate, gets the next numbers, oldest first; the panel
numbers it the same way before `terms` runs.

A term is identified by itself, since it is the one name for its idea. T numbers are
local shortcuts for conversation and never go into shared files. A term left twice by
a merge stops every `terms` command, and so CI, until one is removed.

## Why
Keyed and sorted, a merge touches only the entries changed. Numbers given in two
clones at once would clash, so they never leave the clone.
