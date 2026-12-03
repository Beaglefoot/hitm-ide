import { test } from "node:test";
import assert from "node:assert/strict";
import { chip, hintHover, pill, retiredHover, termHover } from "../src/core/hoverCard.ts";
import type { TermEntry } from "../src/core/types.ts";
import { hintCard, retiredCard, termCard } from "../webview/cards.ts";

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
    .replace(/&nbsp;/g, " ")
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
  assert.match(words(hover), /^T6 open, recommended, not settled foo test idea Other words: bar Settle… Go to definition Find references$/);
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
