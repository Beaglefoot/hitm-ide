---
id: 20261216-143740
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #17
---
# An inflection of a word counts as a use of it everywhere except the exact checks, and only a retired word's inflection or a typo is a hint

An inflection of a term or of an open entry's word is how the word is used, so it
gets no hint but the word's card and colour, wherever the exact word gets them:
documents, the user's sent messages and Claude's replies in the panel. A hint is only
an inflection of a retired word (`hover summaries`) or a typo of any word (`diagarm`).

The index and `terms where` count inflections of every word, retired ones too, found
as the terms server finds them, so a card's count and `terms where` agree; `where`
lists each as `inflection of 'hover card'`, and Find references lists the same places.
`terms check` and the Stop hook stay exact. A not-here mark on an inflection keeps its
text as written, as on a near match. A stemmer can join unrelated words (`dismissed`
and `dismissal`); **Not this idea here** takes such a place out.

## Why
`hover cards` is the term in use, and a hint on it would cost attention for nothing; a
retired word's inflection is still the retired word. Counting inflections makes the
count say where the idea is used, not where one spelling of it is. The checks that
interrupt, the Stop hook and CI's `terms check`, stay exact, since only exact matches
may interrupt.

Written from DESIGN.md, where it was settled in session d261cf19 (#2, #3), and built
in commit d1724ff (P82).
