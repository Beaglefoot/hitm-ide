import { test } from "node:test";
import assert from "node:assert/strict";
import { buttonSvg, chip, defaultLook, hintHover, pill, pillSvg, retiredHover, termHover, themeLook } from "../src/core/hoverCard.ts";
import type { TermEntry } from "../src/core/types.ts";
import { hintCard, retiredCard, termCard } from "../webview/cards.ts";
import { NO_ORIGIN } from "../src/core/origin.ts";

// The editor's hover card is the panel's card drawn with what a hover allows:
// the same blocks, in the same order, with the same words.
const card: TermEntry = { id: 1, status: "settled", idea: "The small card over a *term*", rec: "hover card", term: "hover card", words: ["hover card", "pop-up"] };
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "foo", term: "", words: ["foo", "bar"] };
const spread = { places: 3, files: 1 };
const colours = { term: "#4EC9B0", retired: "#CCA700", open: "#C586C0" };
const at = { folder: "/p", uri: "file:///p/a.md", line: 4 };

/** What a card reads as, tags, entities and Markdown marks left out. */
const words = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&ensp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\*\*/g, "")
    .replace(/\\(.)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

test("a term's hover card reads as its panel card", () => {
  assert.equal(words(termHover({ ...card }, spread, colours, at)), words(termCard({ ...card, spread })));
});

test("a settled term's cards have Rename…, a retired word's and an open entry's do not (P28)", () => {
  assert.ok(words(termHover(card, spread, colours, at)).endsWith("Find references Rename…"));
  assert.ok(words(termCard(card)).endsWith("Find references Rename…"));
  assert.ok(!words(retiredHover(card, "pop-up", spread, colours, at)).includes("Rename"));
  assert.ok(!words(retiredCard(card, "pop-up")).includes("Rename"));
  assert.ok(!words(termCard(open)).includes("Rename"));
});

test("a term's code names read alike on both cards: five, in their words' colours, then how many more (P93)", () => {
  const names = ["hoverCard", "HoverCardView", "popUp", "renderHoverCard", "hover_card", "HOVER_CARDS", "popUps"].map((name, line) => ({
    name,
    word: /pop/i.test(name) ? "pop-up" : "hover card",
    kind: "Function",
    path: "/p/src/card.ts",
    line,
    character: 0,
  }));
  const hover = termHover({ ...card }, spread, colours, at, undefined, names);
  const panel = termCard({ ...card, spread }, names);
  assert.equal(words(hover), words(panel));
  assert.match(words(panel), /Code names: hoverCard ?, HoverCardView ?, popUp ?, renderHoverCard ?, hover_card and 2 more/);
  assert.match(hover, /<span style="color:#CCA700;">popUp<\/span>/);
  assert.match(panel, /class="code-name retired"[^>]*>popUp</);
  assert.equal(words(retiredHover(card, "pop-up", spread, colours, at, undefined, names)), words(retiredCard({ ...card, spread }, "pop-up", names)));
  assert.doesNotMatch(termHover({ ...card }, spread, colours, at, undefined, []), /Code names/);
});

test("a retired word's and a near match's hover cards read as their panel cards", () => {
  assert.equal(words(retiredHover(card, "Pop-ups", spread, colours, at)), words(retiredCard({ ...card, spread }, "Pop-ups")));
  for (const hit of [
    { entry: card, matched: "pop-ups", word: "pop-up", kind: "inflection" as const },
    { entry: card, matched: "hover crad", word: "hover card", kind: "typo" as const },
  ]) {
    assert.equal(words(hintHover(hit, at)), words(hintCard(hit)));
  }
});

test("an open entry's hover card has Settle… where the panel has its box, and its name and other words in text", () => {
  const hover = termHover(open, undefined, colours, at);
  assert.match(words(hover), /^T6 open, recommended, not settled foo test idea Other words: bar Origin not recorded: proposed before origins were kept, or outside a Claude Code session\. Settle… Go to definition Find references$/);
  assert.match(hover, /command:hitm\.settleTerm\?[^"]*%22foo%22/);
});

test("pills and chips use only what a hover allows: spans with colour, background, inline-block and radius", () => {
  const allowed = /^(color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(background-color:(#[0-9a-fA-F]+|var\(--vscode(-[a-zA-Z0-9]+)+\));)?(display:inline-block;)?(border-radius:[0-9]+px;)?$/;
  for (const html of [termHover(open, spread, colours, at), retiredHover(card, "pop-up", spread, colours, at), hintHover({ entry: card, matched: "pop-ups", word: "pop-up", kind: "inflection" }, at)]) {
    for (const [, style] of html.matchAll(/style="([^"]*)"/g)) assert.match(style, allowed);
  }
  assert.match(pill("settled", "#4ec9b0"), /color:#4ec9b0;background-color:#4ec9b02e;/);
  assert.match(pill("x", "teal"), /color:var\(--vscode-descriptionForeground\);background-color:#8080802e;/);
  assert.match(chip("Go", "hitm.showTerm", ["/p", 1, false]), /^<a href="command:hitm\.showTerm\?%5B%22%2Fp%22%2C1%2Cfalse%5D">/);
});

test("buttons can be drawn as the panel's, as images inside their links, the label as alt text", () => {
  const images = {
    button: (label: string, primary: boolean) => ({ src: `file:///s/${primary ? "p" : "s"}-${label}.svg`, width: 100, height: 24 }),
    pill: (label: string) => ({ src: `file:///s/pill-${label}.svg`, width: 60, height: 17 }),
  };
  const html = termHover(open, spread, colours, at, images);
  assert.match(html, /<a href="command:hitm\.settleTerm\?[^"]*" title="Settle…"><img src="file:\/\/\/s\/p-Settle….svg" alt="Settle…" width="100" height="24"><\/a>/);
  assert.match(html, /alt="Go to definition"[^>]*><\/a>&ensp;<a [^>]*><img [^>]*alt="Find references"/);
  assert.match(html, /<img src="file:\/\/\/s\/pill-open, recommended, not settled.svg" alt="open, recommended, not settled" width="60" height="17" align="absmiddle">/);
  assert.equal(words(html), words(termHover(open, spread, colours, at)).replace(/ Settle… Go to definition Find references$/, "").replace(" open, recommended, not settled", ""));
});

test("a button image has the panel's padding and colours, its label centred", () => {
  const { svg, width, height } = buttonSvg("Find references", false, defaultLook(true));
  assert.equal(height, 24);
  assert.ok(width > 28 + 70 && width < 28 + 110, String(width));
  assert.match(svg, /<rect width="\d+" height="24" rx="3" fill="#2a2d2e"\/>/);
  assert.match(svg, /text-anchor="middle"[^>]*font-size="12" fill="#cccccc">Find references<\/text>/);
});

test("a theme that leaves out the secondary button's colours gets VS Code's: its foreground and list hover", () => {
  // Gruvbox Dark Medium names the primary button's colours only.
  const gruvbox = { foreground: "#ebdbb2", "button.background": "#45858880", "button.foreground": "#ebdbb2", "list.hoverBackground": "#3c383680" };
  const look = themeLook(gruvbox, true);
  assert.deepEqual([look.foreground, look.secondaryForeground, look.secondaryBackground], ["#ebdbb2", "#ebdbb2", "#3c383680"]);
  assert.match(buttonSvg("Open", false, look).svg, /fill="#3c383680"\/>.*fill="#ebdbb2">Open</);
  const own = themeLook({ ...gruvbox, "button.secondaryForeground": "#ffffff", "button.secondaryBackground": "#000000" }, true);
  assert.deepEqual([own.secondaryForeground, own.secondaryBackground], ["#ffffff", "#000000"]);
  assert.deepEqual(themeLook({}, false), defaultLook(false));
});

test("a pill image has the panel badge's padding and its colour on an 18% tint, grey when muted", () => {
  const look = { ...defaultLook(true), font: "Inter" };
  const { svg, height } = pillSvg("settled", "#4EC9B0", look);
  // 17px drawn, raised 1.5px in a 20px image, so it centres on a number like T6.
  assert.equal(height, 20);
  assert.match(svg, /<rect width="\d+" height="17" rx="8.5" fill="#4EC9B02e"\/>/);
  assert.match(svg, /y="8.5" dominant-baseline="central"/);
  assert.match(svg, /font-family="Inter" font-size="11" fill="#4EC9B0">settled</);
  assert.match(pillSvg("near match", undefined, look).svg, /fill="#9d9d9d2e"/);
});

test("an image is as wide as the page measured its label, else the estimate with a margin", () => {
  const look = { ...defaultLook(true), widths: { "11:open, recommended, not settled": 150 } };
  assert.equal(pillSvg("open, recommended, not settled", "#C586C0", look).width, 150 + 14);
  const estimated = pillSvg("open, recommended, not settled", "#C586C0", defaultLook(true)).width - 14;
  assert.ok(estimated > 140, String(estimated));
});

test("a term's hover card has Go to origin when the term records one, as its panel card does (P41)", () => {
  const origin = { session: "aaaa1111-2222-3333-4444-555555555555", message: "u1" };
  const coined = { ...card, origin };
  const hover = termHover(coined, spread, colours, at);
  assert.match(hover, /command:hitm\.goToOrigin\?/);
  assert.ok(decodeURIComponent(hover).includes(JSON.stringify([origin])));
  assert.match(retiredHover(coined, "pop-up", spread, colours, at), /hitm\.goToOrigin/);
  assert.doesNotMatch(termHover(card, spread, colours, at), /hitm\.goToOrigin/);
  // Without one, a muted line above the buttons says why, on both cards.
  assert.match(words(termHover(card, spread, colours, at)), new RegExp(`${NO_ORIGIN.term.replace(/\./g, "\\.")} Go to definition`));
  assert.match(termCard(card), /<p class="muted origin-none">Origin not recorded: proposed[^<]*<\/p><div class="card-actions">/);
  assert.equal(words(hover).endsWith("Go to origin"), words(termCard(coined)).endsWith("Go to origin"));
});
