---
id: 20261218-170555
status: active
date: 2026-12-18
topic: index
origin: session 89bafd51 #6
---
# A term's hover card counts its places in files only, and Find references lists the conversations

A term's hover card keeps its count of places in the project's files (`2 places in 1
file of the project's Markdown`); places in conversations are not added to it. They
are listed where all of a term's places are listed: by `terms where`, and in the
editor by Find references (P40).

## Why
The card is drawn on every hover, and a count of conversations would change with every
turn. Places in conversations are personal; the files are what the team shares.
