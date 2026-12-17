---
id: 20261217-192330
status: active
date: 2026-12-17
topic: index
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #7
---
# Go to origin lands under a band naming the item, and an old ADR is found where its decision number was settled

Where Go to origin lands, the panel shows a band above the message: "Origin of ADR
20261217-145538: Cards go in the panel", "Origin of hover card · T1", "Origin of D2: …".
It has a close button, the next jump replaces it, and it stays when the panel redraws.

An old ADR names only its session and its decision's number there. The message is the
user's message before Claude's last `dec N <answer>` in that transcript, or the
user's own `/dec N …`. When neither is there, the session opens at its start and the
band says so: "Decided in this session as #7; the message it was settled in was not
recorded."

## Why
Landing on a message, or at the top of a session, without a word about why leaves the
user to work out what it has to do with the ADR or term they came from. Most old ADRs
were settled with `dec N`, so their message can be found without rewriting them.
