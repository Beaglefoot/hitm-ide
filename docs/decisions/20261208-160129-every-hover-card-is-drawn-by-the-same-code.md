---
id: 20261208-160129
status: active
date: 2026-11-18
topic: conversation-panel
---
# Every hover card is drawn by the same code

The conversation panel, the sidebar and the ticket graph share the card code
(`webview/cards.ts`, `webview/ticketCard.ts`, `webview/hover.ts`).

## Why
So a card is the same wherever it shows.
