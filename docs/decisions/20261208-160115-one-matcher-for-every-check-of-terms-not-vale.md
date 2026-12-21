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

## Amended 2026-12-16

origin: session f4dc8cb2 #19

**The terms server and `terms` read a file alike, so every count agrees**

The terms server reads a Markdown file as `terms index` reads it: prose only, with
code fences, inline code and `>` quotes skipped, and longer words matched first. In a
code file both read the comments `terms comments` gives (ADR 20261209-150032), as
Markdown, with code names split into words; there exact matches and inflections count,
never typos, and `terms check` takes exact matches only. So `terms index`, `terms
where`, `terms check`, Find references and a card's count all count the same places.
`terms N` reads a code file's comments too, so it finds a not-here mark on a line that
also holds code (`let y = 3; // a popUp`).

## Why
A card's count, `terms where` and Find references must agree, or the user can trust
none of them. One reading, in one place, keeps them agreeing as the rules change.

Written from DESIGN.md, where it was settled in commit 5e71c45 (the terms server) and
commit edc4e9b (P91, code comments in the index).
