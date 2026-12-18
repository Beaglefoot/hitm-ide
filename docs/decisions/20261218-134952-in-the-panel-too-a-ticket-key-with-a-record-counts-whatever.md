---
id: 20261218-134952
status: active
date: 2026-12-18
topic: references
origin: session 456e1088-9188-4e44-be16-d54bccc4977a message 451c9779-33de-4cd3-857f-6041ba200d76
gist: "I recommend the same rule in both places. → /dec 6 agree"
---
# In the panel too, a ticket key with a record counts whatever its prefix

With `hitm.ticketPrefixes` set, a key whose prefix is not listed still counts as a
ticket in the conversation panel when the window has a record of it, as it does in
documents (ADR 20261216-144055). The panel draws it as a reference with its card,
records where it is cited, and keeps what Claude reads of it with a tracker tool. It
is not fetched on its own: a citation fetches only keys whose prefix is listed, and
Fetch in its card fetches the rest.

## Why
A record is the evidence that a key is a ticket, whatever its prefix. Records for
unlisted prefixes come mostly from links: a fetched ticket's links to other projects
(PLT-123 blocks INFRA-12) leave stub records, and their keys should read the same in
a reply as in a document. Listing every project a link can reach would be the
alternative, and it would also make each of them fetch on its own. Keeping the
fetch to listed prefixes keeps background queries to the projects the user chose.
