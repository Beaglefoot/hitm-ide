---
id: 20261218-170540
status: active
date: 2026-12-18
topic: index
origin: session 89bafd51 #2
---
# The transcript index keeps places only, never the text of a message

The transcript index keeps, for each transcript, how far it was read and the number of
the user's last message, and for each place the message's id, its number, who wrote
it, where its line starts in the file, the place in the message and the word. It keeps
no copy of the text and no full-text index: the line shown with a place is read back
from the transcript when it is shown.

## Why
Transcripts are mostly tool output (message text is about 1% of them), but a heavy
user's month can still be gigabytes. Three designs were weighed. A SQLite database
with the text and an FTS5 index keeps a second copy of personal conversations and
tens of MB more. A contentless FTS5 index with byte offsets into the transcripts
avoids the copy but is machinery for two rare events only: matching a newly proposed
word, and free-text search. Places only was chosen: a full scan costs little (Python
reads transcripts at about 250 MB/s; this project's 35 MB are read and matched in
under a second), and a full-text index can be added if real use measures it slow.
