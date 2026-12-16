---
id: 20261216-135425
status: active
date: 2026-12-16
topic: terms
origin: session f58b8423 #9
---
# A term rename always opens the Refactor Preview, with every group ticked but the other forms

A term rename (P28) always opens VS Code's Refactor Preview: every edit is marked as
needing confirmation, which is the only way an extension gets the preview. VS Code
then starts those edits unticked, so HITM ticks each group itself through the
preview's own commands: the places, the code names and the diagram labels start
ticked. The other forms of the term (another inflection, which gets the new term as
written) stay unticked, in their own group, to tick the ones to change. Should the
ticking fail, a message in the status bar says to tick the changes and Apply.

## Why
The user wants to see the changes before they are written, so the preview is not
skipped when nothing seems doubtful. A rename can touch many places, too many to
tick one by one, and Apply stays greyed out while nothing is ticked. The other forms
are the edits most likely to read wrong, so they wait for a tick.
