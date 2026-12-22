---
id: 20261222-093543
status: active
date: 2026-12-22
topic: architecture
origin: session 01e08983-b8b7-44fc-9c60-e5d4b4a8fd22 message 4bff556f-8fa5-45fe-a743-d2305155653c
gist: "Answer with `/dec 3 …` or agree, and I'll do P52 that way. → I agree on P52"
---
# VS Code first, and what carries to another editor is the tools and the terms server, not the panel

HITM is built for VS Code. What another editor can reuse is the tools in `tools/`
(`terms`, `dec`, `places`, and the `hitm` plugin's hooks and skills), which work
wherever Claude Code runs, and the terms language server, which needs nothing from
VS Code: it runs over stdio for any language client and offers a plain client the
standard features (hover cards as Markdown, definition, references, diagnostics,
quick fixes, semantic tokens), and VS Code's client the rest through its own
requests. Tests keep it so: the server and `src/core/` import nothing from VS Code,
and the server answers a plain LSP client with no HITM options.

The conversation panel, the sidebar and the outline are VS Code's, and are not
kept neutral for another editor.

## Why
Zed, the editor in view, cannot draw panels or webviews from an extension, and
shows Claude in its own agent panel through ACP. A panel page kept neutral would
have nowhere to show there; the page already talks to its host through typed
messages, but the host behind it (panels, sessions, sidebar, about 5,000 lines) is
VS Code's, and rewriting that is the real cost of any second host. What Zed can
use is a language server and Claude Code's plugins, so those are what stay
portable. Keeping the page neutral as well was weighed and dropped: it costs care
on every change for a host nobody has asked for. A Zed extension of our own was
parked as a later item rather than built now, since it cannot be tested here.
