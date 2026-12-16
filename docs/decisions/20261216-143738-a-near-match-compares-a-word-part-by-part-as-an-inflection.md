---
id: 20261216-143738
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #16
---
# A near match compares a word part by part, as an inflection first, then as a typo of one edit (two in parts of nine letters or more)

A near match is looked for only in what exact matches leave, and only as an
inflection first, then as a typo, longest word first. It compares the word part by
part, with the same text between parts (any spaces for a space, else the exact text,
as in `pop-up`): each part the same, or with the same stem, and at most one part
misspelt. A typo is one edit, a swap of two letters counting as one, or two edits in
parts of nine letters or more. It compares the words as written, and without a final
`s` the word lacks (`diagarms`), not their stems. A part with `*` matches only as
`terms` reads it.

## Why
An exact match is certain, so a near match never competes with one. An inflection is
the likelier reading of a word that differs, so it is tried before a typo, and the
longest word first, so `hover cards` is not read as `card`. Stems are too loose for
typos: `discuss` and `dismissal` stem one letter apart. A long part takes a second
slip without becoming another word; a short one does not. A false hint costs the user
more than a miss.

Written from DESIGN.md, where it was settled in commit d1e9602 (P80), on ADR
20261208-160113 and ADR 20261208-160114.
