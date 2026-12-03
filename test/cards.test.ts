import { test } from "node:test";
import assert from "node:assert/strict";
import { hintCard, retiredCard, termCard, termKey } from "../webview/cards.ts";
import { hoverMarkdown } from "../src/core/termMatch.ts";
import type { TermEntry } from "../src/core/types.ts";

// The panel's cards say what the editor's hover says (hoverMarkdown), in HTML.
const card: TermEntry = {
  id: 1,
  status: "settled",
  idea: "The small card over a term",
  rec: "hover card",
  term: "hover card",
  words: ["hover card", "pop-up"],
  spread: { places: 3, files: 1 },
};
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "foo", term: "", words: ["foo", "bar"] };
const text = (html: string) => html.replace(/&#39;/g, "'").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("a term's card has the hover's lines: idea, Not, and how far its words reach", () => {
  const hover = hoverMarkdown({ entry: card, word: "hover card", matched: "hover card" }, card.spread);
  const html = termCard(card);
  for (const line of hover.split("\n\n").slice(1)) assert.ok(text(html).includes(line.replace(/`/g, "")), line);
  assert.match(html, /Not: <code>pop-up<\/code>/);
});

test("an open entry's card says it is open as the hover does, and lists its other words to settle with", () => {
  const html = termCard(open);
  assert.match(html, /open, recommended, not settled/);
  assert.match(html, /Other words: <button[^>]*>bar<\/button>/);
});

test("a retired word's card opens with the hover's sentence", () => {
  const hover = hoverMarkdown({ entry: card, word: "pop-up", matched: "Pop-up" });
  assert.equal(text(retiredCard(card, "Pop-up")).split(" The small")[0], "retired word " + hover.split("\n")[0].replace(/`|\*\*/g, ""));
});

test("term, retired-word and near-match cards offer Go to definition and Find references (P84)", () => {
  const near = hintCard({ entry: card, matched: "pop-ups", word: "pop-up", kind: "inflection" });
  for (const html of [termCard(card), termCard(open), retiredCard(card, "pop-up"), near]) {
    assert.match(html, /data-action="term-definition" data-id="\d+"[^>]*>Go to definition</);
    assert.match(html, /data-action="term-references" data-id="\d+"[^>]*>Find references</);
  }
});

test("F12 and Shift+F12 on a focused term, retired word or near match ask for its definition or references", () => {
  const key = (k: string, shiftKey = false) => ({ key: k, shiftKey, preventDefault() {} }) as unknown as KeyboardEvent;
  const el = (kind: string, k: string) => ({ dataset: { kind, key: k } }) as unknown as HTMLElement;
  assert.deepEqual(termKey(key("F12"), el("term", "T1")), { type: "showTerm", id: 1, references: false });
  assert.deepEqual(termKey(key("F12", true), el("retired", "T3")), { type: "showTerm", id: 3, references: true });
  assert.deepEqual(termKey(key("F12"), el("hint", "T2")), { type: "showTerm", id: 2, references: false });
  assert.equal(termKey(key("F12"), el("decision", "D1")), undefined);
  assert.equal(termKey(key("Enter"), el("term", "T1")), undefined);
  assert.equal(termKey(key("F12"), undefined), undefined);
});
