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

## Amended 2026-12-16

origin: session f4dc8cb2 #17

**An inflection of a word counts as a use of it everywhere except the exact checks, and only a retired word's inflection or a typo is a hint**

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

## Amended 2026-12-16

origin: session f4dc8cb2 #18

**A hint in a sent message offers only Retire it too, run through the panel**

In the user's sent messages, a hint has a faint dotted underline, and its card shows
the hint's text. A sent message cannot be edited and is not a place in a file, so its
card offers neither **Replace** nor **Not this idea here**. On an inflection of a
retired word it offers **Retire it too**, which runs `/terms alias N -w WORD` in the
panel; the word is then underlined as retired.

## Why
Replace would edit what was already sent, and a not-here mark needs a place in a file.
Retire it too improves the list for every later message, and running it through the
panel keeps one way into the list, with no turn spent.

Written from DESIGN.md, where it was settled in session fff7357e (#2, #3), and built
in commit c7dd8f7 (P25).
