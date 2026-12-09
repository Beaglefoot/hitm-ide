import { test } from "node:test";
import assert from "node:assert/strict";
import { findInNames, nameParts, nameRules, spoken, wordAsSpoken } from "../src/core/codeNames.ts";
import { commentsOnly } from "../src/core/comments.ts";
import { near, rules, scan } from "../src/core/termMatch.ts";
import type { TermEntry } from "../src/core/types.ts";

// P29: code names in comments are read as the words they are made of.

const card: TermEntry = {
  id: 1,
  status: "settled",
  idea: "The small card over a term",
  rec: "hover card",
  term: "hover card",
  words: ["hover card", "hover-card", "pop-up"],
};
const panel: TermEntry = { id: 4, status: "settled", idea: "A view", rec: "panel", term: "panel", words: ["panel", "view"] };
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "composer", term: "", words: ["composer", "message box"] };
const cpp: TermEntry = { id: 8, status: "open", idea: "A language", rec: "C++", term: "", words: ["C++"] };
const ruleList = rules([card, panel, open, cpp]);
const named = nameRules(ruleList);

const parts = (name: string) => nameParts(name).map((p) => name.slice(p.start, p.end));

/** The code names' words in TEXT's comments, as [matched, word, kind]. */
function inNames(text: string, language = "typescript", path?: string) {
  const found = findInNames(named, scan(ruleList, commentsOnly(text, language)!, path), path);
  return [...found.hits.map((h) => [h.matched, h.word, "exact"]), ...found.near.map((h) => [h.matched, h.word, h.kind])];
}

test("a code name splits at case changes, underscores and acronyms", () => {
  assert.deepEqual(parts("hoverCard"), ["hover", "Card"]);
  assert.deepEqual(parts("HoverCard"), ["Hover", "Card"]);
  assert.deepEqual(parts("hover_card"), ["hover", "card"]);
  assert.deepEqual(parts("HOVER_CARD"), ["HOVER", "CARD"]);
  assert.deepEqual(parts("HTTPServer"), ["HTTP", "Server"]);
  assert.deepEqual(parts("utf8Decode"), ["utf8", "Decode"]);
  assert.deepEqual(parts("__init__"), ["init"]);
  assert.deepEqual(parts("наборФич"), ["набор", "Фич"]);
});

test("a word on its own is no code name; a name reads as its words, with columns back into it", () => {
  assert.equal(spoken("Hover"), undefined);
  assert.equal(spoken("HOVER"), undefined);
  const said = spoken("_hoverCard")!;
  assert.equal(said.text, "hover Card");
  assert.equal(said.column(0), 1);
  assert.equal(said.column(6), 6);
  assert.equal(said.column(10), 10);
});

test("an entry's word is compared as words: hyphens and underscores are spaces; one with an edge that is not a word is left out", () => {
  assert.equal(wordAsSpoken("pop-up"), "pop up");
  assert.equal(wordAsSpoken("hover_card"), "hover card");
  assert.equal(wordAsSpoken("набор* фич*"), "набор* фич*");
  assert.equal(wordAsSpoken("C++"), undefined);
});

test("a term, a retired word and an open word in code names, longest first, each at its columns", () => {
  const text = "// Draws the hoverCard, not a POP_UP; see sidebarView and messageBox.\nconst hoverCard = 1;";
  assert.deepEqual(inNames(text), [
    ["hoverCard", "hover card", "exact"],
    ["POP_UP", "pop-up", "exact"],
    ["View", "view", "exact"],
    ["messageBox", "message box", "exact"],
  ]);
  const hit = findInNames(named, scan(ruleList, commentsOnly(text, "typescript")!)).hits[2];
  assert.deepEqual([hit.line, hit.start, hit.end], [0, text.indexOf("View"), text.indexOf("View") + 4]);
  assert.deepEqual(hit.name, { line: 0, start: text.indexOf("sidebarView"), end: text.indexOf("sidebarView") + "sidebarView".length });
});

test("the term itself is not taken for a retired word that reads alike as words", () => {
  const found = findInNames(named, scan(ruleList, "the hoverCard"));
  assert.deepEqual(found.hits.map((h) => h.word), ["hover card"]);
});

test("an inflection in a code name is found by its stem; a typo is not", () => {
  assert.deepEqual(inNames("# hover_cards and popUps and a hoverCrad", "python"), [
    ["hover_cards", "hover card", "inflection"],
    ["popUps", "pop-up", "inflection"],
  ]);
});

test("only comments count; a name in inline code is a mention, and prose words stay with prose", () => {
  assert.deepEqual(inNames("const popUp = 1; // the `popUp` and hover card"), []);
  assert.deepEqual(inNames('x = "hoverCard"  # nothing here', "python"), []);
});

test("the rest comes back with every code name blanked, matched or not", () => {
  const found = findInNames(named, scan(ruleList, "a fooBar and a hoverCard"));
  assert.equal(found.rest[0].trim(), "a        and a");
});

test("a name marked not this idea here, by its text and the words around it, is left out", () => {
  const text = "// the popUp drawn here";
  const lines = scan(ruleList, commentsOnly(text, "typescript")!).lines;
  const start = text.indexOf("popUp");
  const mark = { path: "src/a.ts", word: "popUp", near: near(lines[0], start, start + 5) };
  const marked: TermEntry = { ...card, notHere: [mark] };
  const list = rules([marked]);
  const found = findInNames(nameRules(list), scan(list, commentsOnly(text, "typescript")!, "src/a.ts"), "src/a.ts");
  assert.deepEqual(found.hits, []);
  // Another file, or other words around it, is not marked.
  assert.equal(findInNames(nameRules(list), scan(list, commentsOnly(text, "typescript")!, "src/b.ts"), "src/b.ts").hits.length, 1);
});
