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

## Amended 2026-12-22

origin: session af1eb505-5f07-451b-9ba6-362270fb879c message 9775109e-a527-437e-b300-b6508278c09c

**Discuss in a session open read-only forks that session, and the side discussion is that session's**

Discuss in a session open read-only forks that session where the selected
passage's turn ends, so Claude has read the session up to there and nothing
after it; when Claude Code no longer keeps the transcript, the side
discussion starts from a digest, as a handoff does. The side discussion
belongs to that session, not to the main conversation: it records its
decisions in that session's ledger, is kept with it, comes back with it
after a restart, and goes with it when the session is continued. Bring back
and Merge wait until then, since a session open read-only takes no
messages.

## Why
The passage is about that session, so that session is what Claude should
have read. A side discussion of the main conversation would see none of it,
and continuing first would replace the conversation in progress just to ask
a question. Forking at the end of the turn, rather than at the end of the
session, keeps later messages from colouring the answer.
