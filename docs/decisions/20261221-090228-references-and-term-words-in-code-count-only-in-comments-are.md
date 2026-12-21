---
id: 20261221-090228
status: active
date: 2026-12-21
topic: decisions
origin: session 3f45737e #8
---
# References and term words in code count only in comments, are drawn as decorations, and F12 on a ticket opens its record

In code, references and term words count in comments only: decisions (`[[adr:id]]`,
and `ADR id` where the file exists), tickets and issues, files that exist, plan items
and headings, and the term list's words. Identifiers in the code itself are not
checked; renaming one is the language's own server's job. A bare `#12` stays out, as
in Markdown. The terms server finds comments from each language's syntax (`//` and
`/* */`, `#`, `--`, `<!-- -->`, and so on), skips string literals so that `"http://x"`
is not taken for one, and counts Python's docstrings as comments; inside a comment it
reads as in Markdown, so inline code is a mention. A string is not prose: an import's
path is not a link. In a language whose comments it does not know, only decisions
count, anywhere in the file, since their form is specific enough. A commit message, in
the box or in `COMMIT_EDITMSG`, is read whole, for references only.

Each reference gets the card it has in Markdown, F12 as in Markdown (a ticket's opens
its record in `.claude/tickets/`), and Cmd+click on a ticket, which opens its page in
the browser; each term word its card, its colour by kind, and the diagnostics, hints
and quick fixes it has in a document. They are coloured as in Markdown: a reference
in the link colour, a ticket bold, or the error colour with a wavy underline for a
missing one; a term word in its kind's colour. VS Code's client asks the server for
them with a request of its own and draws them as decorations. The commit message box
takes no decorations, so it is not coloured.

## Why
Comments are where code speaks prose; elsewhere a reference's or a word's look-alike
is code, and a card on every identifier would crowd the language's own hover. Not
semantic tokens, which the server registers for Markdown alone so that a language
keeps its own colours. F12 on a ticket opens its record, as in Markdown, so a
reference answers the same keys wherever it is cited.
