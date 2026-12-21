---
id: 20261221-155253
status: active
date: 2026-12-21
topic: index
origin: session b006cca5-a476-4419-98c4-2f456f934e7c message 8da51442-23a8-4698-a1d4-8c68ad91c93e
gist: "Answer with `/dec 1 …` and `/dec 2 …`, or just \"agree\", and I'll start building it in the order above. → agree. Go ahead"
---
# A plan item and a heading have Find references from the index, as an ADR and a ticket have

A document item, a plan item (`P40`) or a heading (`DESIGN#outline`), has Find
references wherever an ADR and a ticket have it: Shift+F12 in a document, and in the
conversation panel, the sidebar and the outline. The terms server answers it from the
index's places by the same code that answers an ADR and a ticket: the item's own line
first, then its places in files, then its places in conversations. Its card has Find
references beside Open in the editor, and Go to definition and Find references in the
panel.

## Why
An item is cited the way an ADR is, and the index already keeps its places. One code
path gives every document reference the same keys, buttons and results, and adds
nothing to keep in step.
