---
id: 20261208-160153
status: active
date: 2026-12-02
topic: terms
---
# Retired words are diagnostics in open documents, with the terms server's own quick fixes

The terms server flags each retired word in open Markdown documents as a diagnostic:
`"pop-up" is retired: use "hover card" (T1)`. Only open documents; `terms check`
covers the repo. A term and an open entry's words are not flagged.

Its quick fixes are its own, so another editor gets them too. **Replace** writes the
term, capitalised when the word started with a capital (`Pop-up` becomes `Hover card`)
and plural when the word reads as an English plural (ends in `s`, not `ss`, `us` or
`is`), so `pop-ups` becomes `hover cards`; other languages get the term as written.
**Not this idea here** runs `terms rm N @ path:line:col --text -` with the open
document's text on stdin, so it works with unsaved edits; a not-here mark made in a
sentence that is never saved lapses, as after a rewrite.

On a hint, **Replace** writes the term for a retired word, and otherwise puts the
misspelt part right (`diagarm` becomes `diagram`). **Retire it too** comes only on an
inflection, titled `Retire "pictures" too, for "diagram" (T2)`, so it says what it
does: it runs `terms alias N -w WORD @ path:line`, with a capital that only starts a
sentence made small, and the form becomes a retired word, matched exactly by the
server, `terms check` and the Stop hook. **Not this idea here** on a hint records the
text as written (`terms rm N @ path:line:col -w TEXT`), since it is not one of the
entry's words; the not-here mark keeps that text as its word, and the server leaves
out a near match whose text and surrounding words a not-here mark names.

## Why
Only open documents, so the Problems panel does not list every retired word in the
repo. Each fix is a click, not a chat turn, and makes the checker more exact over
time. A typo is not retired, so the shared list holds no misspellings.
