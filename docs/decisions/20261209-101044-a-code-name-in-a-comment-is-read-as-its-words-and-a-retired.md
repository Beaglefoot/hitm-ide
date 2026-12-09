---
id: 20261209-101044
status: replaced by 20261209-110848
date: 2026-12-09
topic: terms
origin: session 376215fd #2
---
# A code name in a comment is read as its words, and a retired one is renamed, not replaced

A code name written bare in a comment (`hoverCard`, `hover_card`, `POP_UP`,
`HTTPServer`) is split into the words it is made of and matched as they are: an
entry's word is compared with it as words (`pop-up` as `pop up`), and any run of its
whole parts can match (`view` in `sidebarView`). Exact matches and inflections count
(`hoverCards`), never typos. In inline code a name stays a mention, as any word does.

A retired word in a code name is a diagnostic without **Replace**: the name is renamed
where it is defined, with the language's own rename, which changes every use.
**Not this idea here** puts the not-here mark on the whole name
(`terms rm N @ path:line:col -w NAME`).

## Why
Claude writes most comments and names code in them; a retired word in a name is the
drift the term list is there to catch. Replacing the word in one comment would leave
the comment naming something that does not exist. A typo in a name is a guess at a
name someone chose, so it is not hinted.
