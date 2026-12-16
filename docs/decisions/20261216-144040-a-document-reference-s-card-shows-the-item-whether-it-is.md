---
id: 20261216-144040
status: active
date: 2026-12-16
topic: references
origin: session f4dc8cb2 #28
---
# A document reference's card shows the item, whether it is done, and the items it needs

A document reference's card shows the item's text, whether a checklist item is done,
and the heading it sits under; a heading's card shows the start of its section. A
click opens the file at the line. Ticking a box in the file shows at once.

An item that ends with `(needs: P26, P39)`, as open items in PLAN.md do, is shown
without that suffix. Its card lists each item it needs, by its text and whether it is
done, a click opening it, and one no file defines as not found. An open item's card
then says which needs it waits for, or that it is ready when all are done.

## Why
The card answers what the user would open the file for: what the item says and
whether it is done. `(needs: …)` is plain text anyone can write in the file, and the
card turns it into what can start now.

Written from DESIGN.md, where it was settled in commit e220f6f (P69) and commit
3587c8f (P78, needs).
