---
id: 20261214-142007
status: active
date: 2026-12-14
topic: conversation-panel
origin: session 92549658 #15
---
# The sidebar is one webview with folding sections, and shows what the tab with focus is about

The sidebar is one webview filling HITM's activity bar container, with its own folding
sections. It shows what is relevant to the tab with focus, and never two things mixed.

While a conversation's tab has the focus, it lists that conversation: the main one, or
a session open read-only, with that session's ledger and the tickets it cites; a side
discussion's panel counts as the main conversation. Its sections are Decisions, ADRs,
Terms, Tickets and Side discussions. A line above them names the conversation
("Main conversation", or "Session 5bffda77: its title"), and a card's answer goes to
that conversation's ledger. Closing the listed panel goes back to the main
conversation; with no conversation open the sidebar offers to open one.

While a file's tab has the focus, it shows that file alone, under its name, and nothing
of the conversation: the ADRs the file cites; the terms whose words it uses, in Open and
Settled, with those using a retired word first and flagged; its other document
references; and its tickets, Mentioned (cited in the file) and Unmentioned (tickets
with a record linked at any distance from those, which the file never cites). Each row
says how many places the file has it, and a click goes to the first. The ADRs have no
Not cited group.

Focus moving to the sidebar itself, or to a tab that is neither a conversation nor a
file, keeps what is shown. Once the shown file has no tab left, the sidebar shows the
focused file's tab, else the conversation. Up and Down move between rows, Enter acts.

## Why
A webview rather than VS Code's tree views, so that hovering a row shows the
conversation's own hover card, with the same buttons and answer box; a tree view's
tooltip cannot hold a text box. One webview rather than several, because a card cannot
reach outside its webview and would be cut off in a short section.

Following the tab with focus, rather than keeping the conversation's lists while an
editor has it, lets the sidebar answer what a file is about without a separate view.
Showing the file's items above the conversation's lists mixed two unrelated things in
one list; a separate view in the Explorer, beside VS Code's Outline and Timeline, would
have kept them apart but added a second place to look, and a short view cuts off cards.

A file's terms and tickets take the conversation's groups because they mean the same
there: an open term is one the team has not settled, and an unmentioned ticket is one
the file's tickets link to. A Not cited group of ADRs would list every other ADR in the
project, the same for any file and about none of them, so the file's ADRs stay one list.

## Amended 2026-12-16

origin: session f4dc8cb2 #9

**The sidebar lists open items first with the done ones folded below, and a row shows only its number and text**

In the sidebar, each section of a conversation's lists puts what
is open first and folds what is done below it:

- Decisions: Open, oldest first, then Decided, folded. A row is the number and the
  question ("D3: …"). Answering is in the card, as in the conversation: Agree and the
  answer box, or **Change answer** once decided; both run `/dec N …` through the
  panel. Clicking a decision scrolls the panel to where Claude raised it: the first
  reply that cites it, else its `dec add` call.
- ADRs, shown only when the project has decision files: Cited, those the user's
  messages and Claude's replies cite (`[[adr:id]]` or `ADR id`, not in code), newest
  citation first; then Not cited, folded, active ones first, each newest first. A row
  is `ADR <id>` and the title. Clicking one opens its file; its card is the ADR's
  card, with **Go to** on a cited one, which scrolls the panel to the message that
  last cites it.
- Terms: open entries, then settled terms, folded. A row is only the term (for an open
  entry, the recommended word). An open entry is settled from its card, in the sidebar
  and the conversation alike: a box filled with the recommended term, which can be
  edited, the other words as buttons that fill it, and **Settle** (or Enter), which
  runs `/terms N <term>`. A settled term's card shows its retired words.
- Tickets: Mentioned, the keys cited in this conversation and its side discussions,
  newest first; then Unmentioned, tickets with a record, linked at any distance from
  the mentioned ones, that the conversation never cites itself, by key. Tickets the
  tracker said do not exist are left out. A mentioned ticket's card has **Go to**.
- Side discussions, last: Open, then Merged, folded, oldest first. A row is the number
  and the start of the quote ("S2: …"). Clicking one opens it; its card has **Go
  to**, which scrolls the panel to the passage. In a session open read-only, opening
  one says to continue the session first.

A row's dot is hollow yellow for open and filled green for decided, settled or a
standing ADR, so done reads the same in every list; a replaced ADR's dot is dashed. A
ticket's dot is its status category, dashed for a stub.

## Why
What still needs the user is what they come to the sidebar for, so it comes first, and
what is done stays a click away without crowding it. A row is one short line so a
section reads at a glance; the rest is in its card, which holds the row's actions too
(ADR 20261208-160144). Decisions and side discussions are listed in the order they came
up; tickets and cited ADRs newest first, since the latest citation is the likeliest to
go back to.

Written from DESIGN.md, where it was settled in session 610cfe1d (#4, #16, #17) and
session 333d6736 (#1, #3), and built in commit b5622b1 (P10), commit 2c81606 (P71) and
commit dfb465e (P87).
