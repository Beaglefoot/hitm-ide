# HITM

A VS Code extension for working with Claude when you are the person in the middle.
Replies arrive in a conversation panel, not a terminal. References in a reply get a
hover card and a link, and ```mermaid fences are drawn as diagrams at their natural
size (click one to fit it to the panel).

| Reference | Written as | Card shows | Click |
|---|---|---|---|
| Term | `[[hover card]]` or `[[T1]]`, both shown as the term; in your messages, also the settled term in plain text | Term, idea, retired words | Pins the card |
| Retired word | The word in inline code; in your messages, also in plain text | Which term replaces it | Pins the card |
| Decision | `[[D3]]` or `[[#3]]` | Question, recommendation, answer; **Agree** or your own answer, **Change answer** once decided | Pins the card |
| Your message | `[[M5]]`; click a message's badge to insert it. Claude cites its replies as "the answer to [[M5]]" | How the message and its answer start | Scrolls to it |
| Ticket | `PLT-123` | Key | Opens `hitm.ticketUrl` |
| File | `path:line`, `dir/file.ext` or a bare `name.ext`, linked only when the file exists | Path | Opens it in the editor |

Answering from a card runs `/dec N <answer>` for you, as if you had typed it.

Cards read the project's term list (`terms path`) and this session's decision ledger
(`dec path`), and update when either file changes.

`/dec` and `/terms` run in the panel, so their output shows at once and costs no
tokens; Claude reads it with your next message. `/dec sync`, `/terms sync` and
`/terms scan` go to Claude with the skill's instructions. Other slash commands go to
Claude as typed.

## Side discussions

Select text in the main discussion and press **Discuss** to talk about it in a second
panel. The main discussion does not move and does not see the side discussion.

- **Context** (`hitm.sideDiscussion.context`): `fork` (default) copies the main session,
  so the side discussion knows everything the main one does; its turns read the whole
  context, mostly from the prompt cache. `handoff` starts fresh with the passage, the
  reply it came from, and a digest of the main discussion.
- **Read-only**: editing tools are off, the permission mode is always `default`, and
  commands other than `dec` and `terms` need your approval.
- **Decisions** go to the main session's ledger: a hook rewrites Claude's `dec` calls
  to `dec -s <main session>`, and `/dec` typed in the side panel runs against it.
- **Bring back** has a small model (`hitm.summaryModel`) summarize the side discussion;
  you can edit the summary, and it goes out with your next main message.
- **Merge** sends the whole side discussion with your next main message, shows it folded
  in the main discussion, and closes it.
- Each button shows its cost in tokens. `[[S1]]` links to a side discussion.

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
- `src/core/activity.ts` tracks what a session has going on (thinking, tool calls,
  background tasks) for the thinking row and the activity spinner.
- `src/core/prompt.ts` is appended to Claude Code's system prompt and teaches the
  reference markup.
- `src/core/markup.ts` turns a reply's markdown into HTML with references marked. It
  runs in the webview and in tests.
- `src/core/snapshot.ts` reads and watches the term list and the ledger.
- `src/core/commands.ts` runs `/dec` and `/terms` for the panels, and expands their
  skills for `sync` and `scan`.
- `src/core/passage.ts` finds a side discussion's passage in the reply it was
  selected in, so the page can highlight it.
- `src/core/side.ts` holds what side discussions send: the first message, the handoff
  digest, transcripts for Bring back and Merge, token estimates, and the `dec` rewrite.
- `src/sidePanel.ts` is a side discussion's panel and its read-only session.
- `src/panel.ts` is the main webview panel, and owns the side discussions' state: permission dialogs, AskUserQuestion as quick
  picks, opening files and links, and history kept per project folder in global
  state, so it survives restarts even in a window with no folder open.
- `webview/` is the page: entries, hover cards, diagrams, the composer.
- `src/core/answer.ts` turns an answer typed in a decision's hover card into its
  `/dec` line.

## Checks

```bash
npm run typecheck && npm test
```
