---
id: 20261218-170553
status: active
date: 2026-12-18
topic: index
origin: session 89bafd51 #4
---
# The transcript index is brought up to date with every terms index run, reading only what each transcript added

Each `terms index` run, and each `terms where` or Find references, which run it first,
looks at every transcript: one that has not changed is not read, one that grew is read
from where the last run stopped (a line still being written waits for the next run),
and one that no longer begins as it did is read again from the top. A change to the
entries' words starts every transcript over, as it starts the files over.

## Why
Transcripts only grow, so an offset is enough to read each new line once. Starting
over on a change of words keeps one rule for files and transcripts, and costs little:
this project's 35 MB of transcripts, 589 messages, are read in 0.1 s and matched
against its 11 entries in 0.65 s. A separate path for a newly proposed word (a scan
for that word alone, or a full-text query) was weighed and is not needed at that cost.
