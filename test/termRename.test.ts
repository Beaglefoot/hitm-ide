import { test } from "node:test";
import assert from "node:assert/strict";
import { bareName, findInNames, isName, nameRules, renamedName } from "../src/core/codeNames.ts";
import { findNear, inflectedUses, nearRules, type NearHit } from "../src/core/nearMatch.ts";
import { rules, scan, splitLines, type TermHit } from "../src/core/termMatch.ts";
import { diagramEdits, plainForm, renameEdits, renamedWord, renameProblem } from "../src/core/termRename.ts";
import type { TermEntry } from "../src/core/types.ts";
import { lineComments } from "./lineComments.ts";

// P28: renaming a term writes the new term at each of its places.

const card: TermEntry = { id: 1, status: "settled", idea: "The card over a term", rec: "hover card", term: "hover card", words: ["hover card", "pop-up"] };
const lens: TermEntry = { id: 2, status: "open", idea: "A way to look", rec: "lens", term: "", words: ["lens", "glass"] };
const ruleList = rules([card, lens]);

/** The places find references gives in prose TEXT: exact words and inflections of terms. */
function placesIn(text: string): TermHit[] {
  const found = scan(ruleList, text);
  const near = findNear(nearRules(ruleList), found) as NearHit[];
  return [...found.hits, ...inflectedUses(near)];
}

const apply = (text: string, edits: Array<{ line: number; start: number; end: number; text: string }>) => {
  const lines = splitLines(text);
  for (const e of [...edits].sort((a, b) => b.line - a.line || b.start - a.start)) {
    lines[e.line] = lines[e.line].slice(0, e.start) + e.text + lines[e.line].slice(e.end);
  }
  return lines.join("\n");
};

test("renamedWord carries case and number over", () => {
  assert.equal(renamedWord("hover card", "hover card", "info card"), "info card");
  assert.equal(renamedWord("Hover cards", "hover card", "info card"), "Info cards");
  assert.equal(renamedWord("HOVER CARD", "hover card", "info card"), "INFO CARD");
  assert.equal(renamedWord("UI", "UI", "user interface"), "user interface");
  assert.equal(renamedWord("boxes", "box", "panel"), "panels");
  assert.equal(renamedWord("наборы фич", "набор фич", "feature view"), "feature view");
});

test("only case and number count as the term's plain form", () => {
  assert.ok(plainForm("Hover  cards", "hover card"));
  assert.ok(!plainForm("hover-carded", "hover card"));
});

test("a rename writes the term and its inflections, not retired words", () => {
  const text = "A hover card, two Hover cards and a pop-up.\nHOVER CARD here; `hover card` is a mention.";
  const edits = renameEdits(splitLines(text), placesIn(text), card, "info card");
  assert.deepEqual(edits.map((e) => e.group), ["places", "places", "places"]);
  assert.equal(apply(text, edits), "A info card, two Info cards and a pop-up.\nINFO CARD here; `hover card` is a mention.");
});

test("a code name in a comment is renamed whole, in its style", () => {
  const text = "// the hoverCard and HOVER_CARDS hold it\nconst x = 1;";
  const comments = lineComments(text, "//");
  const named = nameRules(ruleList);
  const found = scan(ruleList, comments);
  const inNames = findInNames(named, found);
  const hits = [...inNames.hits, ...inflectedUses(inNames.near)];
  const edits = renameEdits(splitLines(text), hits, card, "info card");
  assert.equal(apply(text, edits), "// the infoCard and INFO_CARDS hold it\nconst x = 1;");
});

test("a declared code name is renamed in its style", () => {
  const named = nameRules(ruleList);
  assert.equal(renamedName(named, "hoverCardView", "hover card", "info card"), "infoCardView");
  assert.equal(renamedName(named, "HoverCards", "hover card", "info card"), "InfoCards");
  assert.equal(renamedName(named, "popUpView", "hover card", "info card"), undefined);
});

test("a diagram's [[term]] labels are renamed in mermaid fences only", () => {
  const text = "See [[hover card]].\n\n```mermaid\nflowchart LR\n  A[\"[[Hover Card]]\"] --> B[[Load]]\n```\n\n```text\n[[hover card]]\n```";
  const edits = diagramEdits(text, "hover card", "info card");
  assert.deepEqual(edits.map((e) => [e.line, e.text, e.group]), [[4, "Info card", "diagrams"]]);
});

test("a new term may not be another entry's word, nor the same", () => {
  assert.equal(renameProblem([card, lens], card, "glass"), '"glass" is a word of T2 (open).');
  assert.equal(renameProblem([card, lens], card, "hover card"), '"hover card" is already the term of T1.');
  assert.equal(renameProblem([card, lens], lens, "x"), "T2 is open: settle it before renaming it.");
  assert.equal(renameProblem([card, lens], card, "info  card"), undefined);
});

test("a code name is renamed as its language's rename takes it: the name alone", () => {
  // TypeScript lists a function with its parentheses; the rename must not write them.
  assert.equal(bareName("renderHoverCards()"), "renderHoverCards");
  assert.equal(bareName("render(n: number)"), "render");
  assert.equal(bareName("Panel.hoverCard"), "hoverCard");
  assert.equal(bareName("hoverCard"), "hoverCard");
  assert.ok(isName("renderInfoCards"));
  assert.ok(isName("$el_2"));
  assert.ok(!isName("renderInfoCards()"));
  assert.ok(!isName("info card"));
});
