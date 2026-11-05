# HITM

A VS Code extension for working with Claude when you are the person in the middle.
Replies arrive in a conversation panel, not a terminal. References in a reply get a
hover card and a link, and ```mermaid fences are drawn as diagrams at their natural
size (click one to fit it to the panel).

| Reference | Written as | Card shows | Click |
|---|---|---|---|
| Term | `[[T1]]`, `[[hover card]]`, or the settled term in plain text | Term, idea, retired words | Pins the card |
| Retired word | The word in plain text | Which term replaces it | Pins the card |
| Decision | `[[D3]]` or `[[#3]]` | Question, recommendation, answer | Pins the card |
| Your message | `[[M5]]`; click a message's badge to insert it. Claude cites its replies as "the answer to [[M5]]" | How the message and its answer start | Scrolls to it |
| Ticket | `PLT-123` | Key | Opens `hitm.ticketUrl` |
| File | `path:line`, `dir/file.ext` or a bare `name.ext`, linked only when the file exists | Path | Opens it in the editor |

Cards read the project's term list (`terms path`) and this session's decision ledger
(`dec path`), and update when either file changes.

## Run it

```bash
npm install && npm run build
```

Then press F5 in VS Code (the "Run extension" configuration), and in the new window
run **HITM: Open conversation** from the command palette. **HITM: New conversation**
starts a fresh session with its own ledger.

## How it fits together

- `src/core/session.ts` holds one Claude session through the Agent SDK, in
  streaming-input mode. It loads your user, project and local settings, so CLAUDE.md,
  hooks, skills, `dec` and `terms` work as in the CLI. The session id is chosen up
  front, so the ledger's location is known before the first reply.
- `src/core/prompt.ts` is appended to Claude Code's system prompt and teaches the
  reference markup.
- `src/core/markup.ts` turns a reply's markdown into HTML with references marked. It
  runs in the webview and in tests.
- `src/core/snapshot.ts` reads and watches the term list and the ledger.
- `src/panel.ts` is the webview panel: permission dialogs, AskUserQuestion as quick
  picks, opening files and links, and history kept per project folder in global
  state, so it survives restarts even in a window with no folder open.
- `webview/` is the page: entries, hover cards, diagrams, the composer.

## Checks

```bash
npm run typecheck && npm test
```
