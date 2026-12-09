---
id: 20261209-110849
status: active
date: 2026-12-09
topic: terms
origin: session 376215fd #5
---
# VS Code also renames a code name with a retired word through the language's own rename

In VS Code, a retired word in a code name in a comment also gets the quick fix
**Rename "conversationPage" to "conversationPanel" in the code and its comments**,
where the file's code has the name. It runs the language's own rename from the first
place in the file's code the language accepts (a place inside a string it refuses),
then writes the new name over the old one in the comments, inline code included, of
every file the rename changed. The new name is the one **Replace** would write, in the
name's style. It is not the preferred fix. When the language cannot rename the name,
a message says so and points to **Replace**.

It is the VS Code client's own quick fix, added beside the terms server's: the server
cannot ask another language's server to rename, so another editor offers **Replace**
and **Not this idea here** alone.

## Why
Renaming the identifier is the fix that leaves the code and its comments agreeing;
Replace alone changes one comment and leaves the name and its other mentions as they
were. A language's rename may not touch comments, so the comments are put right after
it. Offering it only where the file's code has the name keeps it from promising a
rename that has nowhere to start. Not preferred, since a rename may change many files.
