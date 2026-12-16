---
id: 20261216-174711
status: active
date: 2026-12-16
topic: terms
origin: session 27926c2a #1
---
# A term rename writes the article before each place to suit the new term, by sound, in the same edit as the place

A term rename (P98) writes the article before each place of the term to suit the
new term: `a hover card` becomes `an info card`, and `an info card` becomes `a user
card`. Only `a` and `an` change, and only before the term as written in another case
(`A HOVER CARD` becomes `AN INFO CARD`), never before a plural or another
inflection. The article keeps its case.

`a` or `an` goes by the new term's first letter, except where English sounds
otherwise: `an hour`, `an honest`, `an heir`; `a user`, `a unit`, `a unique`, `a
European`, `a one-off`, while the prefix `un` before a vowel stays `an unused`. A
first word in capitals is read by its letters' names (`an MCP`, `a URL`), and a
number starting with 8 takes `an`. The choice goes by the new term as written, not by
a place's capitals.

The article is the word just before the place: on its line, or ending the line
before when both lines have the same lead (prose, or the same comment marker or
quote). An article with a word between (`a new hover card`), one in inline code, and
one ending a heading over the place's line are left alone. A code name in a comment
takes its article only when it starts with the term (`a hoverCard`, not `a
myHoverCard`).

The article goes into the same edit as its place, which then starts at the article,
on the line before when it ends that line. In the Refactor Preview the two are
ticked and unticked together. `terms rename` writes the article the same way in
entry ideas and in the words kept around a not-here mark, on the same line.

## Why
A rename that leaves `a info card` makes the user fix each sentence by hand, which
is what the rename is there to spare. Going by the letter alone gets common words
wrong (`an user`, `a hour`), while a short list of sounds covers the words a term
is likely to start with; a full pronouncing dictionary is not worth it for a term
list. This project wraps its Markdown, so an article often ends the line before.
One edit for article and place means they cannot disagree, which separate edits
could the moment one is unticked. `terms rename` must write what the editor wrote,
or a not-here mark near a renamed place would no longer match its line.
