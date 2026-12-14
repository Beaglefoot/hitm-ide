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
