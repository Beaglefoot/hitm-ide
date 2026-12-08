---
id: 20261208-160123
status: active
date: 2026-11-17
topic: conversation-panel
---
# A decision is answered from its hover card, as `/dec N` would answer it

An open decision's hover card has **Agree**, which records the recommendation as the
answer, written out so the ledger reads on its own, and a text box for another answer
(Enter records it). A decided decision's card offers **Change answer**: the same box,
filled with the current answer, which it overwrites. Reopening stays `/dec reopen N`.

Answering from a card is the same as typing `/dec N <answer>`: the command and `dec`'s
output show in the conversation, and Claude reads them with the next message. In a
side discussion it goes to the main ledger.

## Why
Answering where the decision is shown saves typing its number. Going through `/dec`
keeps one way into the ledger, and no turn is spent.
