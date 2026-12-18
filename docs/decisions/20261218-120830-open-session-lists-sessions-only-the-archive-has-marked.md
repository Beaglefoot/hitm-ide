---
id: 20261218-120830
status: active
date: 2026-12-18
topic: index
origin: session 456e1088-9188-4e44-be16-d54bccc4977a message 60967335-d851-4d5c-a16e-520d5605c060
gist: "Once they're settled, I'd suggest promoting #1–#3 to ADRs, since they shape how the archive works beyond this session. → agree. Go ahead"
---
# Open session lists sessions only the archive has, marked archived, and Continue puts the transcript back first

**Open session** lists the sessions whose transcript only the archive still has, with
the others by age, marked "archived". Such a session opens read-only from its archived
copy, and its header says so. **Continue this session** first copies the archived
transcript back into Claude Code's folder, with its original dates, so Claude Code
resumes it rather than forking it (ADR 20261208-160139).

## Why
A session kept for an origin is still the user's work, and it should be reachable
without a link from a term or a decision. The mark says why Claude Code no longer
lists it. Claude Code resumes only a transcript in its own folder, and a copy dated
now would look as if a terminal had just written it.
