# Plan

Ease the load on the person in the middle: one VS Code window where terms,
decisions, tickets, files and diagrams are symbols with hover cards and links.
Numbers in brackets are decisions in the ledger (`dec N`).

## Conversation panel

- [x] Panel talking to Claude through the Agent SDK, with your settings and hooks
- [x] Markdown replies; hover cards for terms, decisions, tickets and files
- [x] File links only for files that exist, dotfiles included
- [x] Your messages numbered M1, M2, ...; `[[M2]]` scrolls to the message
- [x] Permission dialogs; Claude's questions as quick picks
- [x] History kept per project folder
- [x] `/dec` and `/terms` run in the panel, against the main ledger in side discussions
- [ ] Answer a decision from its hover card, not with `/dec N`
- [ ] Sidebar lists: open decisions, terms, tickets
- [ ] Replies appear as Claude writes them, not block by block
- [ ] Mark references to missing items (`[[M9]]`, `[[D42]]`)
- [ ] Outline of the conversation: topics, terms introduced, decisions raised
- [ ] Later: open an existing session, such as a CLI one, with its ledger

## Side discussions

- [x] Select text in a reply and discuss it in a second panel; the main discussion stays put [12, 15]
- [x] Context from a fork of the main session, or a light handoff, chosen in settings [17]
- [x] Read-only: no file edits; commands other than `dec` and `terms` need your approval [16]
- [x] Decisions go to the main session's ledger [13]
- [x] Bring back: a summary you can edit rides with your next main message [14]
- [x] Merge: the whole side discussion joins the main one and closes [18]
- [x] Cost hints in tokens on Discuss, Bring back and Merge [19]
- [x] `[[S1]]` references with hover cards; a marker in the main discussion

## Terms

- [ ] Terms language server: hover, go to definition, find references
- [ ] Rename a term across docs, comments and diagrams in one step
- [ ] Diagnostics for retired words, with quick fixes: replace, add as a word, ignore here
- [ ] Near matches: inflections and typos as hints [6, 8]
- [ ] Vale style exported from the term list, as a first step [7]
- [ ] Split code names (`hoverCard`, `hover_card`) before matching

## Decisions

- [ ] Hover cards on `D3` in code and commits; CodeLens above the code that cites one
- [ ] Decisions as comment threads on lines
- [ ] Promote a decision to a lasting record (ADR)
- [ ] Where the ledger and term list live, and whether git tracks them [2, 3]

## Tickets

- [ ] Fetch ticket title and status for hover cards (Jira, GitHub)
- [ ] Ticket index, so cards work offline

## Diagrams

- [x] Mermaid fences drawn at readable size
- [ ] Diagram format, and boxes linked to terms [4]
- [ ] Open `.mmd` files as rendered, editable diagrams
- [ ] Renaming a term updates the diagrams that use it

## Knowledge state

- [ ] Track assumptions as items, and show what depends on each
- [ ] Bring `/brief` pages into the panel

## Portability

- [ ] Keep the terms server and the panel page editor-neutral, so Zed can follow
