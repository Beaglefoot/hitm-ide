# HITM

A VS Code extension for working with Claude when you are the person in the middle.
Replies arrive in a conversation panel, not a terminal. References in a reply get a
hover card and a link, and ```mermaid fences are drawn as diagrams fitted to the panel
(click a wide one for full size). A box that names a term in its label,
`A["[[hover card]]"]`, shows the term as its label and the term's hover card anywhere
on the box; other references work in labels too. Other fences tagged with a language are
coloured with your editor's colour theme.

## Requirements

- **Claude Code, installed and logged in.** HITM talks to Claude through the Claude
  Agent SDK, which runs the `claude` on your `PATH` (or the one `hitm.claudePath`
  names), with your login, settings, hooks, skills and MCP servers. It needs the
  Claude Code version its SDK was built for, or a later one of the same major version;
  with an older one the panel says so, and `claude update` fixes it.
- **Python 3.9 or later** as `python3` on `PATH`. The bundled `terms`, `dec` and
  `places` tools are Python; HITM says once a window when it cannot run them.
- **macOS or Linux.** Windows is not supported yet: the bundled tools start by their
  `#!` line.
- Optional: `gh` and `glab`, logged in, for GitHub and GitLab issues; a tracker's MCP
  server in Claude Code, for tickets.

## Install

Download the VSIX from the release, then install it:

```sh
code --install-extension hitm-ide-0.1.0.vsix
```

Or run **Extensions: Install from VSIX…** from the command palette.

## Start

Open a project folder and run **HITM: Open conversation** from the command palette.
**HITM: New conversation**, the **+** in the panel's title bar or `/clear` in the
composer starts a fresh session with its own decision ledger.

## Using it

| Reference | Written as | Card shows | Click |
|---|---|---|---|
| Term | The term or an open entry's word in plain text, in your messages and Claude's replies, inflected too (`hover cards`); or cited, `[[hover card]]` or `[[T1]]`, shown as the term. Coloured as in the editor: teal for a term, purple for an open entry's word | What the editor's hover card says: term, idea, retired words, how many places use them; an open one has a box to settle it; **Go to definition** and **Find references** (F12 and Shift+F12 on a focused term) | Pins the card |
| Retired word | The word in plain text, in your messages and Claude's replies; inline code is a mention and stays code. Amber with a wavy underline | Which term replaces it; **Go to definition** and **Find references** for that term | Pins the card |
| Near match | In your messages only, a faint dotted underline across it, as in the editor: an inflection of a retired word (`pop-ups`) or a typo of any word (`diagarm`) | What it looks like; **Retire it too** on an inflection, which adds it to the entry's retired words; **Go to definition** and **Find references** for the entry it looks like | Pins the card |
| Decision | `[[D3]]` or `[[#3]]` | Question, recommendation, answer; **Agree** or your own answer, **Change answer** once decided | Pins the card |
| Your message | `[[M5]]`; click a message's badge to insert it. Claude cites its replies as "the answer to [[M5]]" | How the message and its answer start | Scrolls to it |
| Ticket | `PLT-123` | Title, type, status and where it came from, a gist, links; **Fetch**, **Show graph**, **Open** | Opens `hitm.ticketUrl` |
| GitHub or GitLab issue | `#12` (once the host confirms it), `owner/repo#12`, `group/project!12` for a merge request, or a link to one | As for a ticket | Opens the issue |
| File | `path:line`, `dir/file.ext` or a bare `name.ext`, linked only when the file exists | Path | Opens it in the editor |
| File or folder you attached | `@path`, `@dir/`, as `@` completion inserts them; linked only when it exists | Path | Opens the file, or shows the folder in the Explorer |
| Numbered item (a document reference) | `P13` where a file defines P13, or `[[P13]]` | The item, done or to do, its file and heading | Opens the file at its line |
| Heading (a document reference) | `[[DESIGN#outline]]` (anchor or heading text), `DESIGN.md#outline`, or a Markdown link to it | The heading and its section's first paragraph | Opens the file at the heading |
| Lasting decision (a document reference) | `[[adr:20261106-163402]]`, shown as its title, or `ADR 20261106-163402` where that file exists | Id, status, topic, title, date, opening paragraph, and what replaced it | Opens the decision's file |

A decision is open; you decide it and it is decided; you promote it to an ADR and it
is promoted. Answering from a card runs `/dec N <answer>` for you, as if you had
typed it. A decided one's card has **Promote to ADR**, which runs `/dec promote N`: Claude
writes the decision as an ADR in `docs/decisions/` (a title, the decision on its own,
why) and `dec promote` files it, with the decision it replaces marked and the index
rewritten. The promoted card links the ADR.

**Go to origin** is on the card of a term, a decision, an ADR or a ticket that records
where it came from, in the panel, the sidebar, the outline and the editor's hover; the
**HITM: Go to origin** command does the same for what is under the editor's cursor. It
opens the session at that message: the one a term was proposed in (`terms propose`
notes it), the one a decision was settled in (`dec N` notes it, and `dec promote`
writes it into the ADR as `origin:` and `gist:`), or the first citation a ticket's
record keeps. A band above that message names what it is the origin of. An older ADR
names only its session and its decision's number there: the message is the one before
Claude's `dec N <answer>` (or the user's `/dec N`) in that transcript, else the session
opens at its start and the band says the message was not recorded. A transcript an
origin names is copied to `~/.claude/hitm/transcripts/<project>/` when the window opens
and whenever the term list, a ledger, an ADR or a ticket record changes, so Claude
Code's cleanup (`cleanupPeriodDays`) does not take it; **Open session** lists such a
session marked archived, and Continue puts its transcript back first. When there is no
transcript (a teammate's, or one gone before it was archived), a message shows the gist
instead. A
card whose item records no origin says **Origin not recorded** where the button would
be, and its tooltip says why.

Cards read the project's term list (`terms path`, with its T numbers from
`terms.local.json` beside it), this session's decision ledger (`dec path`) and the
project's Markdown files, and update when any of them changes.

Document references need no setting. Every heading of the project's Markdown files is
one, and so is a numbered list item such as `- [ ] P13: …` once a file has three with
that prefix (never D, T, M or S, which the panel uses). Claude is told the prefixes
found when its session starts.

Lasting decisions are files in `docs/decisions/`, one each, named by id (the UTC
creation time, `20261106-163402`) and a slug; front matter (`id`, `status: active` or
`replaced by <id>`, `date`, `topic`, `origin`) is optional, and the first heading is
the title. When what those files say changes, the panel runs `dec index`, which writes
`docs/decisions/INDEX.md` (`dec index --check` is for CI). Claude is told about them
when the project has any. `dec promote` also has the project's `CLAUDE.md` import the
index, and points an existing `AGENTS.md` at it, so sessions without HITM or the `dec`
plugin see the ADRs' titles; `dec index` leaves both files alone.

References work in code too, in its comments: decisions, tickets and issues, files
that exist, plan items and headings, but not term words. They are coloured, get the
card they have in Markdown, and F12 opens them (a ticket in the browser). Strings
are not read, so an import's path is not a link. A commit message counts whole, in
Source Control's box or in `COMMIT_EDITMSG`. In a language whose comments HITM does
not know, only `ADR 20261106-163402` and `[[adr:20261106-163402]]` count, anywhere
in the file. In Source Control's commit message box, typing `ADR`
offers the project's decisions by id or title and inserts `ADR id`. In the
terminal, `ADR id` (in `git log`, say) is a link to the file. The extension starts by
itself in a workspace with files in `docs/decisions/`.

While a panel is open, `places index` keeps the project's index current: where each
term's words appear in its Markdown, in its code's comments and in its conversations,
which `terms where "hover card"` lists. It runs when a file of the project or the term list
changes, and reads only the files that changed. Once `GLOSSARY.md` has been synced, a change to it runs glossary sync, and
the conflicts left show as warnings on the glossary's entries, in the Problems panel
too; each way to settle one is a quick fix (Ctrl+. on the entry). The glossary sync
that creates the glossary, or `terms glossary analyze` adopting one, also has the
project's `CLAUDE.md` import it and points an existing `AGENTS.md` at it, so sessions
without the `terms` tool use the terms; later syncs leave both files alone.

In Markdown files the term list's words work as symbols, with or without a panel
open, and so do inflections of terms and open entries' words (`hover cards`).
Hovering over one shows its card, drawn as in the conversation panel: the term
and its status, its idea, its retired words, how widely they are used, and chips for
Go to definition, Find references and, on an open entry, **Settle…**. On a retired word, the card names the term that replaced it.
F12 opens the term's section in the glossary, or its entry in `.claude/terms.json`
before the glossary is synced. Shift+F12 lists every place its words appear,
inflected too, as `terms where` lists them. Words in
code, inline code and `>` quotes are not counted, as `terms` reads them. The names
declared in the code that hold a term's words (`hoverCard`, `pop_up`) come from the
language servers' workspace symbols instead: the card lists the first five, each
opening its declaration, and Shift+F12 lists them all after the places. They are
not counted, since they depend on what each language server has loaded. Words with a
card are coloured by kind: teal for a term, amber for a retired word, purple for a
word of an open entry. To change one, add a rule for `hitmTerm`, `hitmRetiredWord`
or `hitmOpenWord` under `editor.semanticTokenColorCustomizations`.

In an open Markdown file a retired word gets a diagnostic, a squiggly underline,
except in an ADR, which is never rewritten.
Ctrl+. offers **Replace** with the term, or **Not this idea here** when the word
means something else in that place. A near match gets a hint instead, which the
Problems panel leaves out: a faint dotted underline across the match, as in the
conversation panel. It is an inflection of a retired word (`hover summaries`) or a
typo of any word (`diagarm`). Its quick fixes are Replace, Not this idea here and,
on an inflection, **Retire "pictures" too**: it adds the form to the term list as a
retired word, so from then on it is an exact match everywhere, `terms check` and the
Stop hook included, not only a hint here.

`/dec` and `/terms` run in the panel, so their output shows at once and costs no
tokens; Claude reads it with your next message. `/dec sync`, `/dec promote N`,
`/terms sync` and `/terms scan` go to Claude with the skill's instructions;
`/dec promote N` from a side discussion goes to the main conversation, since a side
discussion never edits files. `/clear` starts a new conversation, as **New
conversation** does, and `/resume` opens **Open session**. Other slash commands go
to Claude Code as typed, and its answer shows as a reply, as `/usage` and
`/context` do. A command Claude Code shows only in its own terminal screen, such
as `/mcp`, `/permissions` or `/plugin`, opens in a VS Code terminal instead, in a
Claude Code session of its own, and the conversation says so under the command.

Select a word or a short phrase (up to six words) in any message, in any panel, and
**Propose term** shows beside **Discuss** when no entry has the word yet. It asks
the idea the word names, in one sentence, then the term to recommend: the selected
word, or another you type, which becomes a word of the entry too. It files the
entry with `terms propose`, which notes the panel's newest message as its origin,
and Claude hears of it with your next message.

A tool call shows as one line, red if it failed. Click it to see the whole call and
what it returned: for a command, Claude's description, the command and its output;
for an edit or a write, a diff (a new file as its code), with the lines it added and
removed on the row.

In the message box, `/` at the start lists skills and commands, and `@` lists
files, folders, decisions, terms, tickets, messages, side discussions and document
references. A file goes
in as `@path`, which Claude Code reads as the file itself, as in the CLI; anything
else goes in as its reference (`[[D3]]`, `[[hover card]]`, `PLT-123`). Up and Down
(or Ctrl+N and Ctrl+P) pick, Enter or Tab takes, Esc closes. References in the box are tinted as you type,
red if they point at nothing; once sent, a folder's link shows it in the Explorer.

## Sidebar

The HITM icon in the activity bar opens four lists for the open conversation.
Resting the pointer on a row for a moment shows the same card as in the
conversation, with the same buttons. Cards here and in the outline wait 750 ms (500 ms
in the conversation), so moving the pointer across text or a list does not open them.

- **Decisions**: Open, then Decided and Promoted (folded). Answer one in its card (Agree, or type
  your own). Click one to scroll the panel to where Claude
  raised it.
- **Terms**: open proposals, then settled terms. Settle an open one in its card: edit
  the name or click one of the other words, then **Settle** or Enter.
- **Tickets**, in two groups. **Mentioned**: keys cited in this conversation, newest
  first. **Unmentioned**: tickets linked from those, at any distance, that the
  conversation never cites. Click opens it in the browser; its card lists its links
  and has Fetch, Show graph, Go to (where it was cited) and Open.
- **Side discussions**: Open, then Merged (folded), oldest first. Click one to open
  it; its card has Go to, which scrolls the panel to the passage.

Up and Down move between rows, Enter acts.
Answering and settling run `/dec N …` and `/terms N …` in the panel, as if typed.

The sidebar follows the tab with focus. While a file's tab has it, the sidebar
shows that file alone, under its name: the ADRs it cites, the terms it uses
(Open, then Settled with those using a retired word first, flagged), its other
document references, and its tickets (Mentioned, then Unmentioned: tickets
linked from those that the file never cites), each with how often. Click a row to go to its first place in the
file; its card is the usual one, so Find references still covers the project.
Back on a conversation's tab, its lists return. Clicking into the sidebar, or
into a tab that is neither, keeps what is shown.

## Outline

While the conversation is the active tab, **Conversation Outline** shows in the
Explorer, next to VS Code's own Outline, which has nothing to show for it. The
conversation is grouped into phases of work (Designing, Building, Debugging, …),
each spanning a run of your messages; under each message are the decisions raised,
terms proposed and tickets first cited in its turn, and the side discussions started
on a passage of it. Click a phase to fold it, and anything else to scroll the panel
there (a side discussion to its passage); rows have the usual cards, and a side
discussion's card has Open.

Cmd+Shift+O (Ctrl+Shift+O) in the conversation opens the same outline as a quick
pick. When a turn finishes, the `hitm.summaryModel` model (Haiku by default) labels
it from your message, the tools Claude ran and the start of the reply; a turn not
labelled yet joins the phase before it.

## Tickets

Each cited key gets a record in `.claude/tickets/<KEY>.md` (local; the folder ignores
itself in git): title, status and type with when and where each was learned, a short
gist, the tracker's links, and where the key was cited. An issue's key names its host,
with `+` for each slash in the file name: `github.com+owner+repo#12.md`.

- **GitHub and GitLab issues** come from the workspace's `origin` remote: on github.com
  they are read with `gh`, on a GitLab host `glab` is logged in to with `glab`. Both
  must be installed and logged in. `#12` means origin's repository and is shown as an
  issue only once the host says it exists; `owner/repo#12` and `group/project!12` mean
  origin's host; only a link reaches another one. Each cited issue is read by itself,
  which costs no tokens; `hitm.summaryModel` then writes its gist.

- **Fetching** uses your Claude Code MCP servers (for example the Atlassian one) in a
  small background query on `hitm.summaryModel`, allowed only tools that read. It runs
  by itself for keys whose prefix is in `hitm.ticketPrefixes`; for others, press
  **Fetch** in the card. When Claude itself reads a ticket with a tracker tool, the
  result is kept instead, with no second lookup.
- **Linked tickets** get stub records from their neighbour's response (title,
  status, the link back), marked "as of 14:02 via PLT-100", and are fetched only when
  cited, or on **Fetch** or **Expand**.
- **List children** on an epic's card lists its children, which the epic's own
  response leaves out: a search in the tracker (tokens, like a fetch), or `glab` for a
  GitLab epic's issues and child epics (no tokens). Up to 100 are kept, with the
  tracker's count; each gets a stub with its parent. **Fetch again** on the epic keeps
  them. GitHub has no button: sub-issues come with the issue.
- **Show graph** draws a ticket's links two hops out from the records. Colour is the
  status; a dashed box is a stub. Click a box for its card. An epic with more than
  eight listed children shows eight and a "+N children" box; click it to show the rest.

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

## Open a session

**HITM: Open session…** (also the history icon on the conversation panel) lists the
project's Claude Code sessions, from the panel and from the CLI, newest first. Side
discussions are left out; they open from their main conversation.

- The main conversation opens in its panel. Any other session opens read-only beside
  it: the panel's own history when it kept one, otherwise the session's transcript
  (your messages, Claude's replies, a line per tool call; no thinking). Its decisions come from its own ledger. Claude in the CLI writes `dec 3`,
  `D3` and `T6` rather than `[[D3]]`, so those forms get hover cards too. Answering a decision from its card
  answers it in that session's ledger.
- **Continue this session** makes it the main conversation, resuming the same session,
  so its ledger and message numbers carry on. If the transcript changed in the last
  few minutes, a terminal may still have it open, so Continue copies the session and
  its ledger instead, and says so in the conversation.
- The conversation it replaces, like one **New conversation** replaces, is kept for the
  picker (the last 100 per project) with its numbers, side discussions and outline labels.
- **Discuss** works in a session open read-only too: the side discussion forks that
  session where the passage's turn ends, records its decisions in that session's
  ledger, and stays with it. Bring back and Merge wait until the session is continued,
  and its side discussions go with it then.
- Each of your messages has a link button beside its copy button: it copies
  `vscode://beaglefoot.hitm-ide/session/<id>?message=<uuid>`, which opens the session at
  that message from any file, the terminal or a browser, as Open session does.

**HITM: Search conversations…** (also the search icon on the conversation panel) finds
the messages that hold some text, yours and Claude's, in the project's sessions,
newest session first, as `cdf890cd M4 (you)` with the line that matched; picking one
opens its session at that message, as Open session does. It reads the transcripts as
you type (`places search`) and keeps nothing.

## Settings

| Setting | What it does |
|---|---|
| `hitm.claudePath` | The `claude` to run, when it is not on `PATH`. Empty finds it on `PATH`. |
| `hitm.model` | The model for the conversation. Empty uses your Claude Code default. |
| `hitm.permissionMode` | The permission mode. Empty uses your Claude Code `defaultMode`. |
| `hitm.ticketUrl` | A link for ticket keys, with `{key}` in place of the key. |
| `hitm.ticketPrefixes` | Project keys to treat as tickets, such as `ABC`. |
| `hitm.sideDiscussion.context` | `fork` gives a side discussion the main session's context; `handoff` a digest. |
| `hitm.summaryModel` | The model for summaries, ticket reading and outline labels. |

## What stays local

Session ledgers, the project's index (`.claude/hitm/`), ticket records
(`.claude/tickets/`) and archived transcripts (`~/.claude/hitm/transcripts/`) stay
on your machine. The term list is shared through git only once `terms share` opts the
repository in. HITM reaches the network only through Claude Code, and through `gh` and
`glab` when it reads an issue.

## Licenses

HITM's third-party components and their licenses are listed in
`THIRD-PARTY-NOTICES.md`, inside the extension's folder.
