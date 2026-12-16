---
id: 20261216-144059
status: active
date: 2026-12-16
topic: tickets
origin: session f4dc8cb2 #44
---
# A ticket's card shows its fields and their source, and a ticket the tracker says does not exist is an error

A ticket's card shows its type, status and the status's source, title, gist, links,
how often it is cited, and **Fetch** with the last fetch's size, **Show graph** and
**Open**.

A ticket the tracker said does not exist is an error: its references in the
conversation take the error colour with a wavy underline, its card a **not found**
badge, and its sidebar row an error-coloured dot and description. Only the tracker's
own answer counts: a lookup in which no tracker tool answered (its MCP server did not
connect, or no tool was found) is a failed fetch, not a missing ticket. A not-found
card keeps **Fetch again**, so a ticket made since can be read.

## Why
The card answers what the user would open the tracker for, and shows the cost of
asking again. A wrong key is a reference to nothing (ADR 20261208-160133), but a
tracker that did not answer says nothing about the key, and calling it missing would
be a false alarm.

Written from DESIGN.md, where it was settled in commit b5622b1 (P10, P45, P46).
