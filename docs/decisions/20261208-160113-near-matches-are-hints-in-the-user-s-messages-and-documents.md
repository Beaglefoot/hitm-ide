---
id: 20261208-160113
status: active
date: 2026-11-06
topic: terms
---
# Near matches are hints, in the user's messages and documents only

Near matches are hints in the user's sent messages and in documents only, not in
Claude's replies; the Stop hook keeps to exact matches. Hints use the LSP Hint level:
faint dots, left out of the Problems panel. Their text says what the match looks like:
`"hover summaries" looks like "hover summary", retired: use "hover card"`.

## Why
Attention is the scarce resource, and a near match may be wrong, so it never
interrupts. Claude's replies are restated on exact matches only; a near match there
would cost a turn on a guess.
