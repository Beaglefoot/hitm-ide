---
id: 20261217-192318
status: active
date: 2026-12-17
topic: decisions
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #3
---
# An ADR's front matter names its origin by whole session and message ids, with the gist on a line of its own

`dec promote` writes the origin of a decision that records one as
`origin: session <session id> message <message id>`, both whole, and the gist as
`gist: "…"`, a JSON string. A decision without a recorded origin gets
`origin: session <session id> #N`, the whole session id and its number in that
session's ledger. ADRs written before this, `origin: session f4dc8cb2 #12`, stay as
they are and still work.

## Why
The message id is what opens the session at the message; the first 8 characters of a
session can match more than one session across machines. Quoting the gist keeps a
`#` in it from being read as a comment. ADRs are not rewritten, so the older form is
read too.
