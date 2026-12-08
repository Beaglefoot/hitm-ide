---
id: 20261208-160115
status: active
date: 2026-11-06
topic: terms
---
# One matcher for every check of terms, not Vale

HITM's checker is the only one, not Vale: in the editor the terms server flags retired
words, and over the repo and in CI `terms check` does. Both match as
`src/core/termMatch.ts` does and leave out places with a not-here mark.

The panel's check of the user's messages uses the same matcher: settled terms, retired
words and open entries' words (with the open entry's card), then near matches in what
those leave. Words in a `>` quote are someone else's wording and are not checked, as
the server skips quotes, and inline code is not either. Claude's replies are read the
same way, without hints.

## Why
Vale's rules cannot see not-here marks, and a second matcher would have to be kept in
step; one matcher means the checks agree. A team that already runs Vale may later get
a style exported from the term list, as an option nothing else depends on.
