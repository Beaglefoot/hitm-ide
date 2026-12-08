---
id: 20261208-160124
status: active
date: 2026-11-17
topic: conversation-panel
---
# The panel shows what is going on without live counters

While Claude thinks, a "Claude is thinking…" row sits at the end of the conversation,
where the reply will appear. Thinking is all the time the model works before its next
text or tool call shows; the row goes while a tool runs and comes back when the result
goes to Claude. It shows no token count and no thinking text. It is not kept in
history.

An activity spinner near the right end of the top bar counts what the session has
going on: Claude thinking, each tool call waiting for its result (an approval
included), and each background task (shells, monitors, subagents, workflows), leaving
out the ones the SDK flags as housekeeping. It hides when nothing runs, and keeps going
after a reply while background tasks run. The thinking row stays in the conversation
alongside it.

The spinner's hover card lists each activity: its kind, one line of what it is (the
command or the description), and the clock time it started ("since 14:02"), not a
ticking timer. A background task has **Stop**, which stops that task alone.

## Why
The rows say what is happening. Token counts, thinking text and ticking timers are
reading the user would gain nothing from and would not act on, and moving numbers pull
the eye.
