import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionCard, hintCard, retiredCard, termCard, termKey } from "../webview/cards.ts";
import { ticketCardHtml } from "../webview/ticketCard.ts";
import { NO_ORIGIN, originNote } from "../src/core/origin.ts";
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

test("a card about something that records its origin has Go to origin, carrying it (P41)", () => {
  const origin = { session: "aaaa1111-2222-3333-4444-555555555555", message: "u1", gist: 'the "pop-up" is it' };
  const coined = { ...card, origin };
  for (const html of [termCard(coined), retiredCard(coined, "pop-up"), decisionCard({ id: 3, status: "decided", text: "Where", rec: "", answer: "here", origin })]) {
    assert.match(html, /data-action="go-to-origin" data-session="aaaa1111-2222-3333-4444-555555555555" data-message="u1" data-gist="the &#34;pop-up&#34; is it"/);
  }
  assert.match(decisionCard({ id: 3, status: "promoted", text: "Where", rec: "", answer: "here", adr: "20261217-120000", origin }), /go-to-origin/);
  assert.match(ticketCardHtml("PLT-1", { key: "PLT-1", links: [], cited: 1, fetching: false, origin }, { fetchCost: "~1k", fetchLabel: "Fetch", graph: "show" }), /go-to-origin/);
  for (const html of [termCard(card), decisionCard({ id: 3, status: "decided", text: "Where", rec: "", answer: "here" })]) assert.doesNotMatch(html, /go-to-origin/);
  // What the note where it lands names comes along.
  assert.match(termCard({ ...card, origin: { ...origin, of: "hover card · T1", number: 7 } }), /data-of="hover card · T1" data-number="7"/);
});

test("a card about something with no recorded origin says so above its buttons, and why (P41)", () => {
  const not = (why: string) => `<p class="muted origin-none">${why.replace(/'/g, "&#39;")}</p>`;
  assert.ok(termCard(card).includes(not(NO_ORIGIN.term)));
  assert.ok(decisionCard({ id: 3, status: "decided", text: "Where", rec: "", answer: "here" }).includes(not(NO_ORIGIN.decision)));
  assert.ok(decisionCard({ id: 3, status: "promoted", text: "Where", rec: "", answer: "here", adr: "20261217-120000" }).includes(not(NO_ORIGIN.decision)));
  assert.ok(ticketCardHtml("PLT-1", { key: "PLT-1", links: [], cited: 0, fetching: false }, { fetchCost: "~1k", fetchLabel: "Fetch", graph: "show" }).includes(not(NO_ORIGIN.ticket)));
  // An open decision is settled later, and gets its origin then.
  assert.doesNotMatch(decisionCard({ id: 4, status: "open", text: "When", rec: "now", answer: "" }), /Origin not recorded/);
});

test("the note where Go to origin lands names the item, and says when the message was not recorded (P41)", () => {
  const o = { session: "a41a41a4", of: "ADR 20261201-090000: Cache stays warm", number: 7 };
  assert.equal(originNote(o, true), "Origin of ADR 20261201-090000: Cache stays warm");
  assert.equal(originNote(o, false), "Origin of ADR 20261201-090000: Cache stays warm. Decided in this session as #7; the message it was settled in was not recorded.");
  assert.equal(originNote({ session: "a41a41a4" }, false), "Origin. The message it was settled in was not recorded.");
});
