---
id: 20261209-112600
status: active
date: 2026-12-09
topic: terms
origin: session 376215fd #6
---
# A not-here mark is taken back with Count here again, on Cmd+. where it applies

A not-here mark made from the editor is taken back from the editor with the quick fix
**Count here again**, offered by Cmd+. on any place a not-here mark covers, though
that place has no diagnostic: `Count here again: "popUp" is "hover card" (T1) in this
place`. It runs `terms reopen N @ path:line:col --text -`, giving the tool the text
the server reads (a code file's comments alone, unsaved edits included), as **Not this
idea here** gives it to `terms rm`. The terms server offers it, so every editor has it:
it keeps the places it leaves out for a not-here mark, and knows what each not-here
mark names (a word, a near match's text, or a whole code name).

No message follows a not-here mark; the diagnostic going away says it was made.

## Why
Cmd+Z cannot take a not-here mark back: it is a change to the term list, not an edit
of the file, and once it is made the place has no diagnostic, so nothing in the editor
led back. The terminal (`terms reopen`) worked but meant leaving the editor and
knowing the line and column. A message with **Undo** right after each not-here mark
was weighed and dropped: it interrupts on every use for a choice rarely wanted, and
helps only while it is in sight, where **Count here again** works at any time.
