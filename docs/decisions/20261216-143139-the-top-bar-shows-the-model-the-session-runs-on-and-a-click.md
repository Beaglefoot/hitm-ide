---
id: 20261216-143139
status: active
date: 2026-12-16
topic: conversation-panel
origin: session f4dc8cb2 #8
---
# The top bar shows the model the session runs on, and a click switches it for this conversation

The model in use shows at the right end of the top bar, with the activity spinner to
its left, so the spinner coming and going does not move it. It is the model the
session reports when it starts, not the `hitm.model` setting, which may be empty and
leave the choice to the user's Claude Code default. Before the first message, it is
the model the session will start on, read from Claude Code's list of models.

A click opens a quick pick of the models Claude Code offers; picking one switches this
conversation's model from the next message on, without restarting the session. The
pick is kept with the conversation, so a resumed session starts on it, and a new
conversation starts on the setting again. Each side discussion panel shows and
switches its own model, and its spinner counts only its own session. A session open
read-only and a merged side discussion show no model, since they take no messages.

## Why
When the setting is empty it does not say which model answers, so only the session's
own report is true. Switching without a restart keeps the conversation going. A side
discussion is a session of its own, so its model and its activity are its own.

Written from DESIGN.md, where it was settled in session 9e55da54 (#5, the spinner per
panel) and session e9a4ec8b (#1–#3), and built in commit 5bc23a1 (P56) and commit
349ead5 (P75).
