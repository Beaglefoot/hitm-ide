---
id: 20261208-160127
status: active
date: 2026-11-18
topic: tickets
---
# A ticket is fetched only when cited or asked for; linked ones are stubs

A linked ticket never fetched gets a stub: its title, status and type from the
neighbour's response, and the link back, flagged as learned via that neighbour. It is
fetched in full only when cited in a conversation, on **Fetch** in its card, or on
**Expand** in the graph; never because a neighbour was fetched.

**Show graph** opens a Mermaid flowchart of the ticket's links two hops out, drawn from
the records alone: opening it fetches nothing. Colour is a rough status category (to
do, in progress, done); a dashed box is a stub. Clicking a box shows its card, with
**Expand** on a stub and **Centre here**.

An epic's children are not in the epic's own response, so they are listed only on
request: **List children** on an epic's card, in the conversation panel, the sidebar
and the graph. A tracker's epic is searched through its MCP tools in a query like a
fetch, with its cost on the button; a GitLab epic's issues and child epics are read
through `glab`, with no tokens. GitHub needs no button: sub-issues come with the
issue.

## Why
Each fetch costs tokens. Fetching a ticket because a neighbour was fetched would
spread through the tracker's links, so only what the user cites or asks for is
fetched.

## Amended 2026-12-16

origin: session f4dc8cb2 #46

**An epic's children are a list of their own, up to 100, and its card and graph show the first 8**

An epic's children are kept as their own list on the epic, with when they were listed
and the tracker's count when it has more than the 100 kept. **Fetch again** on the epic
leaves the list alone; the next **List children** replaces it. Each child gets a stub
with a parent link back, and a stub that is no longer a child loses it.

The card shows the first 8 children and how many more there are. The graph shows an
epic's first 8 children and folds the rest into one "+N children" box, which shows
them all when clicked.

## Why
Children are listed only on request, so the list keeps its own
time and is not lost on a fetch of the epic. An epic can have hundreds of children,
which would bury a card or a graph; 8 shows what kind of epic it is, and the rest is a
click away.

Written from DESIGN.md, where it was settled in commit d2d2957 (P62).
