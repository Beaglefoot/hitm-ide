---
id: 20261222-161109
status: active
date: 2026-12-22
topic: conversation-panel
origin: session e8226302-c263-4be0-b155-cf853db45164 message f5be6382-5451-4e5e-9874-de3c8ad1d3d5
gist: "`/usage` showed a report I agree with your proposals"
---
# A slash command Claude Code shows only in its terminal opens in a VS Code terminal, in a session of its own

When Claude Code answers a slash command typed in the panel by saying it shows it
only in its terminal UI ("/help isn't available in this environment", or "Use
`/mcp` in the terminal for details"), the panel does not show that answer as a
reply. It opens a VS Code terminal in the project folder running the same `claude`
the panel runs, with the line typed as its first message, such as `claude "/mcp"`,
and puts a line under the command in the conversation saying it opened there. The
command is found from Claude Code's answer, not from a list kept in the extension.
This holds in a side discussion too.

## Why
Through the Agent SDK, Claude Code gives only text: `/usage`, `/context` or `/model`
answer in full, but `/mcp` gives a one-line summary and `/permissions`, `/plugin`,
`/hooks`, `/memory`, `/login` and others give nothing usable. Their screens are
interactive and exist only in Claude Code's terminal UI, so the panel cannot draw
them; a terminal shows the real one. The terminal's session is a new one, because
resuming the panel's session there would have two processes writing it. Reading
the answer, rather than listing commands, keeps up with commands Claude Code adds or
moves.
