---
id: 20261208-160128
status: replaced by 20261214-142007
date: 2026-11-18
topic: conversation-panel
---
# The sidebar is one webview with folding sections

The sidebar is one webview filling HITM's activity bar container, with its own folding
sections: Decisions, ADRs, Terms, Tickets, Side discussions. It lists the conversation
whose panel was last active: the main one, or a session open read-only, with that
session's ledger and the tickets it cites; a side discussion's panel counts as the
main conversation. Focus moving to an editor keeps the list; closing the listed panel
goes back to the main conversation. A line above the sections names the conversation
listed ("Main conversation", or "Session 5bffda77: its title"), and a card's answer
goes to that conversation's ledger. With no conversation open it offers to open one.
Up and Down move between rows, Enter acts.

## Why
A webview rather than VS Code's tree views, so that hovering a row shows the
conversation's own hover card, with the same buttons and answer box; a tree view's
tooltip cannot hold a text box. One webview rather than several, because a card cannot
reach outside its webview and would be cut off in a short section.
