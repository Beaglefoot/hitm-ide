import { test } from "node:test";
import assert from "node:assert/strict";
import { codeNameHit, findInNames, moreText, nameParts, namePlaces, nameRules, renamed, shownCodeNames, spoken, symbolQueries, wordAsSpoken, type CodeName } from "../src/core/codeNames.ts";
import { readFileSync } from "node:fs";
import { lineComments } from "./lineComments.ts";
import { countAgainTitle, markedHere, markPlace, near, notHereTitle, rules, scan } from "../src/core/termMatch.ts";
import { findNear, nearRules } from "../src/core/nearMatch.ts";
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
function inNames(text: string, marker = "//", path?: string) {
  const found = findInNames(named, scan(ruleList, lineComments(text, marker), path), path);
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

test("names split as the terms tool splits them: tools/terms/scripts/names.json, which its tests read too", () => {
  // The terms tool reads code names in comments with a Python port of nameParts,
  // and its tests check the port against the same file.
  const cases = JSON.parse(readFileSync(new URL("../tools/terms/scripts/names.json", import.meta.url), "utf8")) as {
    parts: Record<string, string[]>;
    spoken: Record<string, string | null>;
  };
  for (const [name, want] of Object.entries(cases.parts)) assert.deepEqual(parts(name), want, name);
  for (const [word, want] of Object.entries(cases.spoken)) assert.equal(wordAsSpoken(word) ?? null, want, word);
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
  const hit = findInNames(named, scan(ruleList, lineComments(text))).hits[2];
  assert.deepEqual([hit.line, hit.start, hit.end], [0, text.indexOf("View"), text.indexOf("View") + 4]);
  assert.deepEqual(hit.name, { line: 0, start: text.indexOf("sidebarView"), end: text.indexOf("sidebarView") + "sidebarView".length });
});

test("the term itself is not taken for a retired word that reads alike as words", () => {
  const found = findInNames(named, scan(ruleList, "the hoverCard"));
  assert.deepEqual(found.hits.map((h) => h.word), ["hover card"]);
});

test("an inflection in a code name is found by its stem; a typo is not", () => {
  assert.deepEqual(inNames("# hover_cards and popUps and a hoverCrad", "#"), [
    ["hover_cards", "hover card", "inflection"],
    ["popUps", "pop-up", "inflection"],
  ]);
});

test("only comments count; a name in inline code is a mention, and prose words stay with prose", () => {
  assert.deepEqual(inNames("const popUp = 1; // the `popUp` and hover card"), []);
  assert.deepEqual(inNames('x = "hoverCard"  # nothing here', "#"), []);
});

test("the rest comes back with every code name blanked, matched or not", () => {
  const found = findInNames(named, scan(ruleList, "a fooBar and a hoverCard"));
  assert.equal(found.rest[0].trim(), "a        and a");
});

test("a name marked not this idea here, by its text and the words around it, is left out", () => {
  const text = "// the popUp drawn here";
  const lines = scan(ruleList, lineComments(text)).lines;
  const start = text.indexOf("popUp");
  const mark = { path: "src/a.ts", word: "popUp", near: near(lines[0], start, start + 5) };
  const marked: TermEntry = { ...card, notHere: [mark] };
  const list = rules([marked]);
  const found = findInNames(nameRules(list), scan(list, lineComments(text), "src/a.ts"), "src/a.ts");
  assert.deepEqual(found.hits, []);
  // Another file, or other words around it, is not marked.
  assert.equal(findInNames(nameRules(list), scan(list, lineComments(text), "src/b.ts"), "src/b.ts").hits.length, 1);
});

test("Replace writes the term in the name's style: camel, Pascal, snake, screaming, one part of it, plural", () => {
  const all = (name: string, term: string) => renamed(name, 0, name.length, term);
  assert.equal(all("conversationPage", "conversation panel"), "conversationPanel");
  assert.equal(all("ConversationPage", "conversation panel"), "ConversationPanel");
  assert.equal(all("conversation_page", "conversation panel"), "conversation_panel");
  assert.equal(all("CONVERSATION_PAGE", "conversation panel"), "CONVERSATION_PANEL");
  assert.equal(all("popUps", "hover card"), "hoverCards");
  assert.equal(renamed("pictureView", 0, 7, "diagram"), "diagramView");
  assert.equal(renamed("sidebarPictures", 7, 15, "diagram"), "sidebarDiagrams");
  assert.equal(renamed("my_picture_box", 3, 10, "diagram"), "my_diagram_box");
  assert.equal(renamed("_messageTextbox", 1, 15, "composer"), "_composer");
});

test("a name's places: in comments, inline code too, and elsewhere, whole names only", () => {
  const text = "const popUp = 1; // the popUp and `popUp`\nlet popUpBox = popUp; // x";
  const at = (from: number) => [text.indexOf("popUp", from)];
  assert.deepEqual(namePlaces(text, lineComments(text), "popUp"), {
    code: [...at(0), text.lastIndexOf("popUp;")],
    comments: [text.indexOf("popUp", 20), text.indexOf("`popUp`") + 1],
  });
  assert.deepEqual(namePlaces(text, undefined, "popUp"), { code: [], comments: [] });
});

test("not this idea here names the idea by its term", () => {
  assert.equal(notHereTitle("pop-ups", card), 'Not this idea here: "pop-ups" is not "hover card" (T1) in this place');
  assert.equal(notHereTitle("picture", panel, "pictureView"), 'Not this idea here: "picture" in "pictureView" is not "panel" (T4) in this place');
  assert.equal(notHereTitle("popUp", card, "popUp"), 'Not this idea here: "popUp" is not "hover card" (T1) in this place');
  assert.equal(notHereTitle("compser", open), 'Not this idea here: "compser" is not "composer" (T6) in this place');
});

test("what a not-here mark names: a word by its word, a near match by its text, a word in a code name by the name", () => {
  const text = "// a pop-up, two pop-ups, the sidebarView";
  const lines = scan(ruleList, lineComments(text)).lines;
  const markOf = (word: string, at: number, end: number) => ({ path: "a.ts", word, near: near(lines[0], at, end) });
  const word = text.indexOf("pop-up");
  const inflected = text.indexOf("pop-ups");
  const name = text.indexOf("sidebarView");
  const marks = [markOf("pop-up", word, word + 6), markOf("pop-ups", inflected, inflected + 7), markOf("sidebarView", name, name + 11)];
  const list = rules([{ ...card, notHere: marks.slice(0, 2) }, { ...panel, notHere: [marks[2]] }]);
  const found = scan(list, lineComments(text));
  const named = findInNames(nameRules(list), found);
  const nearHits = findNear(nearRules(list), { lines: found.lines, rest: named.rest });
  const all = [...found.hits, ...nearHits, ...named.hits];
  assert.deepEqual(all.map((h) => [h.matched, markedHere(h, "a.ts", lines)]), [
    ["pop-up", true],
    ["pop-ups", true],
    ["View", true],
  ]);
  assert.equal(markedHere(all[0], "b.ts", lines), false);
  assert.deepEqual(markPlace(all[2]), { line: 0, start: name, end: name + 11 });
  assert.deepEqual(markPlace(all[0]), all[0]);
});

test("count here again names the idea, as not this idea here does", () => {
  assert.equal(countAgainTitle("pop-up", card), 'Count here again: "pop-up" is "hover card" (T1) in this place');
  assert.equal(countAgainTitle("View", panel, "sidebarView"), 'Count here again: "View" in "sidebarView" is "panel" (T4) in this place');
});

// P93: the names declared in the code, as the language servers list them.

test("the language servers are asked for each word run together and joined by underscores", () => {
  assert.deepEqual(symbolQueries(["hover card", "hover-card", "pop-up", "panel", "view*", "C++"]), ["hovercard", "hover_card", "popup", "pop_up", "panel", "view"]);
});

test("a symbol's name holds a word as a comment's name does; one word on its own too; a qualified name a part at a time", () => {
  const hit = (name: string) => codeNameHit(named, name)?.word;
  assert.equal(hit("hoverCard"), "hover card");
  assert.equal(hit("HOVER_CARDS"), "hover card");
  assert.equal(hit("popUpView"), "pop-up");
  assert.equal(hit("Panel"), "panel");
  assert.equal(hit("Sidebar.popUps"), "pop-up");
  assert.equal(hit("messageBoxes"), "message box");
  assert.equal(hit("hovrCard"), undefined);
});

test("a card lists five code names, then how many more", () => {
  const names = Array.from({ length: 7 }, (_, i): CodeName => ({ name: `hoverCard${i}`, word: "hover card", kind: "Function", path: "/p/a.ts", line: i, character: 0 }));
  const { shown, more } = shownCodeNames(names);
  assert.deepEqual([shown.length, more, moreText(more)], [5, 2, "and 2 more"]);
  assert.deepEqual(shownCodeNames(undefined), { shown: [], more: 0 });
  assert.equal(moreText(0), "");
});
