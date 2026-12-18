---
id: 20261218-120831
status: active
date: 2026-12-18
topic: index
origin: session 456e1088-9188-4e44-be16-d54bccc4977a message 60967335-d851-4d5c-a16e-520d5605c060
gist: "Once they're settled, I'd suggest promoting #1–#3 to ADRs, since they shape how the archive works beyond this session. → agree. Go ahead"
---
# An archived transcript is deleted only when nothing names its session any more

An archived copy stays after Claude Code deletes its original. It is deleted when no
origin in the term list, the ledgers, the ticket records or the ADRs names its session
any more. While any of those files cannot be read or parsed, nothing is deleted.

## Why
The archive exists to outlive Claude Code's cleanup, so the original's going is no
reason to delete it. A copy nothing names is no longer linked, and keeping it would
grow the archive without end. A file read half-way, during a pull or a save, would make
its origins look gone, and a deleted copy cannot be had back.
