---
id: 20261208-160157
status: active
date: 2026-12-04
topic: decisions
---
# A ledger decision is open, decided, then promoted, and only the user promotes

A ledger decision has three states, one word each, and each action takes its word from
the state it leads to: a decision is **open**; you **decide** it and it is **decided**;
you **promote** it to an ADR and it is **promoted**. The ledger, the `dec` listing,
cards and the sidebar (Open, Decided, Promoted) use these words and no others. An ADR
has its own states: active and replaced.

When a decision is decided, Claude proposes promoting it and the user confirms with one
click (`dec promote N` in the CLI). Claude never promotes one itself. `/dec sync` names
the decided rows not yet promoted, and Claude says which it would promote; the ledger
has no "this session only" state. Teammates without the tools write the file by hand.

## Why
One word per state and action, so the user never wonders whether two words are two
states. Promoting puts a decision in front of the whole team, so it is the user's call.
