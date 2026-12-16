---
id: 20261216-144053
status: active
date: 2026-12-16
topic: index
origin: session f4dc8cb2 #39
---
# A message is addressed by its session and entry id, through a `vscode://` link that works from anywhere

The panel sends each message under its entry's id, so a link to a message the panel
sent finds it in the transcript and in the panel's history alike.
`vscode://local.hitm-ide/session/<id>?message=<uuid>` opens that transcript read-only
in the panel at the message, CLI sessions included; it works from any file, the
terminal or a browser. The panel offers Continue this session, and Discuss to fork a
side discussion from that point. M numbers stay per session; a message in another
session shows as "M7 in cdf890cd".

## Why
A message needs an address that outlives the session and works outside the editor, so
an origin, a note or a ticket can point at it. The entry id is that address, and a
`vscode://` link is what any app can open.

Written from DESIGN.md, where it was settled in commit 1d1c99f and built in commit
2968240 (P14, P70).
