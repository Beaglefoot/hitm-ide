---
id: 20261208-160118
status: active
date: 2026-11-06
topic: decisions
---
# ADRs are Markdown files in git, one per decision, named by a timestamp id

ADRs are Markdown files in git, one per decision, named by id and slug, plus an index
generated from them. Hand-written files count, and HITM never requires a field only it
writes.

The id is the creation time in UTC with seconds (`20261106-214612`). The slug is for
people browsing and is not part of the id. `dec index` reports a repeated id (`--check`
fails on it, for CI), and the first file's card names the other file.

## Why
Plain files first: an ADR is readable without any tool, and reviewed in PRs like code.
A timestamp id can be written by anyone without tools, and files sort in order.
