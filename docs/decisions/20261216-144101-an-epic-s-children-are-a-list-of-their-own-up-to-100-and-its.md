---
id: 20261216-144101
status: active
date: 2026-12-16
topic: tickets
origin: session f4dc8cb2 #46
---
# An epic's children are a list of their own, up to 100, and its card and graph show the first 8

An epic's children are kept as their own list on the epic, with when they were listed
and the tracker's count when it has more than the 100 kept. **Fetch again** on the epic
leaves the list alone; the next **List children** replaces it. Each child gets a stub
with a parent link back, and a stub that is no longer a child loses it.

The card shows the first 8 children and how many more there are. The graph shows an
epic's first 8 children and folds the rest into one "+N children" box, which shows
them all when clicked.

## Why
Children are listed only on request (ADR 20261208-160127), so the list keeps its own
time and is not lost on a fetch of the epic. An epic can have hundreds of children,
which would bury a card or a graph; 8 shows what kind of epic it is, and the rest is a
click away.

Written from DESIGN.md, where it was settled in commit d2d2957 (P62).
