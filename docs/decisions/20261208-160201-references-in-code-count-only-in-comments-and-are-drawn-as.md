---
id: 20261208-160201
status: replaced by 20261209-101043
date: 2026-12-07
topic: decisions
---
# References in code count only in comments, and are drawn as decorations

In code, references count in comments only, every kind a Markdown file has but term
words: decisions (`[[adr:id]]`, and `ADR id` where the file exists), tickets and
issues, files that exist, plan items and headings. A bare `#12` stays out, as in
Markdown, and term words wait for code names to be split (P29). The terms server finds
comments from each language's syntax (`//` and `/* */`, `#`, `--`, `<!-- -->`, and so
on), skips string literals so that `"http://x"` is not taken for one, and counts
Python's docstrings as comments; inside a comment it reads as in Markdown, so inline
code is a mention. A string is not prose: an import's path is not a link. In a
language whose comments it does not know, only decisions count, anywhere in the file,
since their form is specific enough. A commit message, in the box or in
`COMMIT_EDITMSG`, is read whole.

Each gets the card it has in Markdown, F12 (a ticket's opens its page), and Cmd+click
on a ticket. They are coloured as in Markdown: the link colour, a ticket bold, or the
error colour with a wavy underline for a missing one. VS Code's client asks the server
for them with a request of its own and draws them as decorations. The commit message
box takes no decorations, so it is not coloured.

## Why
Comments are where code speaks prose; elsewhere a reference's look-alike is code.
Not semantic tokens, which the server registers for Markdown alone so that a language
keeps its own colours.
