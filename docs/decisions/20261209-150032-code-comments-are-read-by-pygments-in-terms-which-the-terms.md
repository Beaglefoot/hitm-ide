---
id: 20261209-150032
status: active
date: 2026-12-09
topic: terms
origin: session 4bc3f1d6 #3
---
# Code comments are read by Pygments in `terms`, which the terms server asks too

A code file's comments are read in one place: `terms comments`, with Pygments' lexer
for the file's name (else for the editor's language id). It keeps the comments and
docstrings, their opening and closing markers blanked, and blanks everything else at
its place, so a line and column hold in the file itself; it answers in JSON lines, and
`--serve` keeps it running for an editor. The terms server keeps one running and asks
it for every code document, instead of a comment reader of its own, so the server and
the tool read the same comments. Pygments is bundled with `terms` as its wheel, so
nothing is installed and CI needs only Python. Without `terms`, a code file has no
comments for the server, and only the decisions it cites count. Splitting code names
stays in both, a single rule for every language, kept in step by a shared
`names.json` that both test suites read.

## Why
Each language writes comments its own way; rules written by hand for each, as the
server had in `comments.ts`, or a Python port of them, do not scale to the languages
a team uses. Grammar libraries already handle the quirks, and Pygments (about 600
lexers) labels every comment the same way. Language servers lost: LSP has no request
for comments, and folding ranges and semantic tokens cover them only in part. VS
Code's own tokens are not given to extensions. A reader in TypeScript on the TextMate
grammars Shiki ships, offered to `terms` as a command, found the same comments but
would have made `terms` and CI need Node; Pygments keeps `terms` in Python and was
faster (28 ms against 230 ms for a 50 KB TypeScript file). It ends `terms` being
standard library only, a reason ADR 20261208-160114 gave for porting the stemmers;
bundling the pure-Python wheel keeps installing `terms` as it was.
