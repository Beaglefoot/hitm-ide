---
id: 20261221-090246
status: active
date: 2026-12-21
topic: index
origin: session 3f45737e #6
---
# The repo index is a Python tool of its own, reads code comments as well as Markdown, and keeps a local cache

The repo index is a Python tool of its own, beside `terms` and `dec`, shipped with the
extension as they are. It reads the project's Markdown files as prose and the comments
of its code files: inside a comment as in Markdown, inline code a mention, and a code
name (`hoverCard`, `HOVER_CARD`) as the words it is made of. What counts as a place is
its providers' to say (ADR 20261221-084942): the terms provider finds where the words
of every entry that is not dismissed appear, longer words first, so `view` does not
count inside `feature view`; the references provider finds where decisions, tickets
and document items are cited. `terms index` and `terms where "hover card"` (a number,
a term or any of its words) keep answering as they do, from this index, so Claude asks
`terms where` instead of grepping. `terms check` and the not-here marks read a code
file the same way, so the hover card's count, find references, `terms where` and
`terms check` agree on code as they do on Markdown.

The rules for what counts as a reference, written in TypeScript for the panel and the
terms server, are ported to Python for the references provider. One file of test
cases, inputs and the places expected, is run by both the TypeScript and the Python
tests, for references and for term words, so the two readings cannot drift apart
without a failing check.

The cache is local, excluded from git and never committed: each file keeps its size,
time, hash and each provider's places, so a run reads only the files that changed,
and a change to one provider's rules or inputs starts that provider's part over.

## Why
Claude and teammates get the index without the editor, as when it lived in `terms`.
It no longer belongs to `terms`, since it records more than term words, and each
provider owns its rules. Python, because the comments come from Pygments and the
index must run from the command line, the Stop hook and CI. A single implementation
was weighed: Rust compiled to WebAssembly is the one form that runs in the panel's
webview, in Node and in Python, but it makes the bundled tools platform-specific
through a native runtime, adds a third toolchain, and rewrites tested matchers,
stemmers included; the rules to share are two matchers, which shared test cases keep
in step for much less. Running the TypeScript rules from Python through Node would
need Node wherever `terms` runs. Code comments count because the editor already gives
term words and references in comments their cards, colours and diagnostics. The cache
is rebuilt from the files, so it has no reason to be shared.
