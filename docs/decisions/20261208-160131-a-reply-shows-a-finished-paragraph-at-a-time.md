---
id: 20261208-160131
status: active
date: 2026-11-18
topic: conversation-panel
---
# A reply shows a finished paragraph at a time

A reply shows a paragraph at a time, each once it is finished, not word by word. A
paragraph shows when its blank line arrives; a code fence, table or list waits until
it is closed. Text on screen never changes and references resolve before it shows.

While a reply is still being written, the thinking row stays under the paragraphs
shown so far: more is coming. A reply stopped part way keeps, in history too, the
paragraphs that showed. A list ends at the first line after a blank line that cannot
be an item or an indent, which the line's first character tells, so a list shows
before the sentence after it is finished.

## Why
The eye keeps its place and nothing invites watching. What this buys over showing the
reply at the end is an early Stop: a long closing reply that goes wrong in its first
paragraph no longer has to be waited out. Word by word was turned down because
Markdown reflows as it arrives, references such as `[[D` show half-made, and moving
text pulls the eye whether or not the user would act on it; the thinking row and the
spinner already say the session is alive.
