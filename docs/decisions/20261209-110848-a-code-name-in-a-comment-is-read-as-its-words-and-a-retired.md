---
id: 20261209-110848
status: active
date: 2026-12-09
topic: terms
origin: session 376215fd #4
---
# A code name in a comment is read as its words, and a retired one gets Replace in the name's style

A code name written bare in a comment (`hoverCard`, `hover_card`, `POP_UP`,
`HTTPServer`) is split into the words it is made of and matched as they are: an
entry's word is compared with it as words (`pop-up` as `pop up`), and any run of its
whole parts can match (`view` in `sidebarView`). Exact matches and inflections count
(`hoverCards`), never typos. In inline code a name stays a mention, as any word does.

A retired word in a code name is a diagnostic whose quick fixes include **Replace**,
which writes the term in the name's own style: words joined by `_` where the name has
them, upper case where the replaced parts are, else camel case
(`conversationPage` becomes `conversationPanel`, `CONVERSATION_PAGE` becomes
`CONVERSATION_PANEL`, `pictureView` becomes `diagramView`), and plural where the
replaced parts read as one (`popUps` becomes `hoverCards`). It is titled as changing
this comment and is not the preferred fix. **Not this idea here** puts the not-here
mark on the whole name (`terms rm N @ path:line:col -w NAME`). Every **Not this idea
here** names the idea it is not by its term, or by its recommendation while it is
open: `Not this idea here: "pop-up" is not "hover card" (T1) in this place`.

## Why
Claude writes most comments and names code in them; a retired word in a name is the
drift the term list is there to catch. Without Replace, the comments that still name
a renamed identifier could only be fixed by hand, since a language's rename may leave
comments alone. It is not preferred because before the name is renamed, replacing it
in one comment leaves the comment naming something that does not exist. A typo in a
name is a guess at a name someone chose, so it is not hinted. The word alone in
**Not this idea here** did not say which idea was meant, so the title names it.
