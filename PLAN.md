# Plan

Ease the load on the person in the middle: one VS Code window where terms,
decisions, tickets, files and diagrams are symbols with hover cards and links.
What to build, by topic. How each part should work, and the decisions behind it,
are in [DESIGN.md](DESIGN.md) under the same heading.

## [Conversation panel](DESIGN.md#conversation-panel)

- [x] Panel talking to Claude through the Agent SDK, with your settings and hooks
- [x] Markdown replies; hover cards for terms, decisions, tickets and files
- [x] File links only for files that exist, dotfiles included
- [x] Your messages numbered M1, M2, ...; `[[M2]]` scrolls to the message
- [x] Permission dialogs; Claude's questions as quick picks
- [x] History kept per project folder
- [x] `/dec` and `/terms` run in the panel, against the main ledger in side discussions
- [ ] In replies, mark terms only where Claude cites them; spelling matches only in your messages ([references](DESIGN.md#references-in-text))
- [ ] Answer a decision from its hover card, not with `/dec N`
- [ ] Sidebar lists: open decisions, terms, tickets
- [ ] Replies appear as Claude writes them, not block by block
- [ ] Mark references to missing items (`[[M9]]`, `[[D42]]`)
- [ ] Outline of the conversation: topics, terms introduced, decisions raised
- [ ] Open an existing session, CLI ones included, at a message ([index](DESIGN.md#index-and-navigation))

## [Side discussions](DESIGN.md#side-discussions)

- [x] Select text in a reply and discuss it in a second panel; the main discussion stays put
- [x] Context from a fork of the main session, or a light handoff, chosen in settings
- [x] Read-only: no file edits; commands other than `dec` and `terms` need your approval
- [x] Decisions go to the main session's ledger
- [x] Bring back: a summary you can edit rides with your next main message
- [x] Merge: the whole side discussion joins the main one and closes
- [x] Cost hints in tokens on Discuss, Bring back and Merge
- [x] `[[S1]]` references with hover cards; a marker in the main discussion
- [ ] Skills that start with a shell step work in side discussions

## [Terms](DESIGN.md#terms)

- [ ] Vale style exported from the term list (`terms export vale`), rerun on settle
- [ ] Your sent messages: underline retired words, hint near matches (stemmer, then edit distance)
- [ ] Terms language server: hover, go to definition, find references
- [ ] Diagnostics with quick fixes: replace, add as a word, not this idea here
- [ ] Rename a term across docs, comments and diagrams in one step
- [ ] Split code names (`hoverCard`, `hover_card`) before matching
- [ ] `GLOSSARY.md` in git as the term list, keyed by term; sightings in a local file
- [ ] `CLAUDE.md` imports `GLOSSARY.md`, `AGENTS.md` points to it; Vale style committed

## [Decisions](DESIGN.md#decisions)

- [ ] Lasting decisions in `docs/decisions/`, named by timestamp, with a generated index
- [ ] `dec promote N`; a Keep for the project button; `/dec sync` lists the ones not promoted
- [ ] `CLAUDE.md` and `AGENTS.md` import the index
- [ ] Move the Decided items of DESIGN.md into the record, and cite them from here
- [ ] Hover cards on decisions in code and commits; CodeLens above the code that cites one
- [ ] Decisions as comment threads on lines

## [Index and navigation](DESIGN.md#index-and-navigation)

- [ ] Background indexer for the repo, incremental; `terms index` and `terms where` in the CLI
- [ ] Index the project's transcripts: the user's messages and Claude's replies
- [ ] Go to definition, peek and find references (Files, Conversations) for terms and decisions
- [ ] Go to origin: record session and message id with a gist; open the panel there
- [ ] `vscode://` links to a message; read-only transcript view; Continue and Discuss
- [ ] Archive origin transcripts so cleanup does not break their links
- [ ] Shared "not this idea here" dismissals next to `GLOSSARY.md`

## [Tickets](DESIGN.md#tickets)

- [ ] Fetch ticket title and status for hover cards (Jira, GitHub)
- [ ] Ticket index, so cards work offline

## [Diagrams](DESIGN.md#diagrams)

- [x] Mermaid fences drawn at readable size
- [ ] Mermaid boxes bound to terms: hover cards, and renames update them
- [ ] Open `.mmd` files as rendered, editable diagrams

## [Knowledge state](DESIGN.md#knowledge-state)

- [ ] Track assumptions as items, and show what depends on each
- [ ] Bring `/brief` pages into the panel

## [Portability](DESIGN.md#portability)

- [ ] Keep the terms server and the panel page editor-neutral, so Zed can follow
