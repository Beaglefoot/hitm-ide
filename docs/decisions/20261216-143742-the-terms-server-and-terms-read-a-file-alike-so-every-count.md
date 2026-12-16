---
id: 20261216-143742
status: active
date: 2026-12-16
topic: terms
origin: session f4dc8cb2 #19
---
# The terms server and `terms` read a file alike, so every count agrees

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
