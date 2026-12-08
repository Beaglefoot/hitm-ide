---
id: 20261208-160155
status: active
date: 2026-12-03
topic: terms
---
# The editor's hover card is drawn as the panel's card, from the same functions

The panel's cards say what the editor's hover says, in the same words, from the same
functions (`src/core/termMatch.ts`): `Not:` for a settled term's retired words,
`Other words:` for an open entry's, `"pop-ups" is retired: use "hover card"` on a
retired word, and how many places in how many files its words appear in, read from the
`terms` index. Only the panel's card for an open entry has the box to settle it, which
lists the other words to pick from.

The panel's card is the look both follow. In VS Code the editor's hover card is drawn
the same way (`src/core/hoverCard.ts`): the same blocks in the same order and words, in
the HTML a hover accepts when trusted, which is spans with a colour, a background,
inline-block and a radius, and `command:` links. Status is a pill with a tinted fill, in
the panel too, since a hover draws no borders, in smaller text as the panel's badge.
The buttons and the pill are the panel's drawn as SVG images (a hover cannot pad a
span), written to the extension's storage and wrapped in links with the label as alt
text; VS Code serves `.svg` files from any folder. Their colours and font are the ones
VS Code gives the panel's page, overrides included, which the page reports; until it
does, the theme file's, with the colours it leaves out filled in as VS Code fills them
(a secondary button's text from `foreground`, its fill from `list.hoverBackground`). An
image cannot measure its text, so the page also reports how wide the pills' and
buttons' labels are in its font; other labels are estimated with a margin. They run the
same actions: Go to definition, Find references, **Settle…** on an open entry (a pick
list of its words, or a term typed in, as there is no text box), and **Retire it too**
on a near match. VS Code's client asks the server what the card shows (`hitm/cardAt`; a
near match's hint carries it), so the server's own hover stays Markdown and Zed shows
that.

## Why
One card, wherever a term shows, so the user learns it once. A hover's HTML is
limited, which is why the pill and buttons are images; the server's hover stays
Markdown so other editors still get a card.
