---
id: 20261208-160106
status: active
date: 2026-11-06
topic: architecture
---
# What the team shares is in git; session ledgers stay local

Session ledgers stay JSON, one per session in `.claude/decisions/`, untracked. What
the team shares is in git: the term list as `.claude/terms.json`, kept in step with
`GLOSSARY.md` (see [Terms](../../DESIGN.md#terms)), and ADRs in `docs/decisions/`.
T numbers and sightings stay in the untracked `.claude/terms.local.json`.

## Why
A ledger is personal scratch: its numbers mean something only in its session. The
term list and ADRs are the team's; as plain files in git they work without HITM and
are reviewed like code.
