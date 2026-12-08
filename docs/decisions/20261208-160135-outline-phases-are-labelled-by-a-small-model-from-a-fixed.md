---
id: 20261208-160135
status: active
date: 2026-11-20
topic: outline
---
# Outline phases are labelled by a small model from a fixed list

A topic is a phase: back-to-back turns in the same activity, merged into one row that
shows the messages it spans ("Designing M1–M4"). The user's messages sit under it,
each by number and first line.

Each finished turn is labelled by the `hitm.summaryModel` model (Haiku by default),
from the user's message, the tools Claude ran and the start of the reply, with one of
a fixed list: designing, building, debugging, reviewing, testing, deploying,
researching. Turns not yet labelled join the phase before them. Labels are kept in
history. Only the main conversation labels turns: a session open read-only shows the
labels its kept history has, and a CLI session's turns read "Not labelled" until it is
continued.

## Why
A wrong label is harmless, since the outline never interrupts, so a small model is
enough. A fixed list lets neighbouring turns merge into one phase.
