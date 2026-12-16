---
id: 20261216-143741
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #18
---
# A hint in a sent message offers only Retire it too, run through the panel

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
