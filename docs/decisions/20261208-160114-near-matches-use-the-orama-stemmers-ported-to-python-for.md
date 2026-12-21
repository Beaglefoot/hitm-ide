---
id: 20261208-160114
status: active
date: 2026-11-06
topic: terms
---
# Near matches use the Orama stemmers, ported to Python for `terms`

Near matches are found with a stemmer for English (Porter) and Russian (Snowball),
from `@orama/stemmers`, then edit distance for typos (words of 5+ letters only). This
serves the terms server and the panel's check of the user's messages. `terms` stems
with the same two stemmers, rewritten in Python; `test/stems.json` holds words and the
stems Orama gives them, and a copy beside the tool's tests checks the Python against
it.

## Why
The editor, the panel and `terms where` have to agree on what counts as the same word.
The rewrite keeps `terms` to Python's standard library, and the shared stems file keeps
the two in step.

## Amended 2026-12-16

origin: session f4dc8cb2 #16

**A near match compares a word part by part, as an inflection first, then as a typo of one edit (two in parts of nine letters or more)**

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
20261208-160113 and the decision above.
