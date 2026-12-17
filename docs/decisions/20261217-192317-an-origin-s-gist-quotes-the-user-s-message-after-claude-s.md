---
id: 20261217-192317
status: active
date: 2026-12-17
topic: index
origin: session a65c4dff-4c09-40cb-924e-499ebc0a7e78 #2
---
# An origin's gist quotes the user's message, after Claude's last sentence before it when the message is short

The gist is the origin's user message, up to 200 characters. When that message is
under 40 characters, Claude's last sentence before it comes first, joined by an arrow:
`Should the cache stay warm across restarts? (#2) → agree`. The sentence is read
without code fences or bold markers, and a tail with no words, such as `(#1)`, stays
with the sentence before it.

## Why
The gist stands in for the transcript when it is gone or belongs to a teammate. A
bare "agree" or "ok" says nothing on its own; the question it answered does.
