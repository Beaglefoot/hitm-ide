import { test } from "node:test";
import assert from "node:assert/strict";
import { bareName, findInNames, isName, nameRules, renamedName } from "../src/core/codeNames.ts";
import { findNear, inflectedUses, nearRules, type NearHit } from "../src/core/nearMatch.ts";
import { rules, scan, splitLines, type TermHit } from "../src/core/termMatch.ts";
import { diagramEdits, fileMoves, importPathEdits, knownPaths, movedPath, namesKeptFile, pathEdits, plainForm, renameEdits, renamedFileName, renamedWord, renameProblem, takesAn } from "../src/core/termRename.ts";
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

type Edit = { line: number; start: number; end: number; text: string; from?: { line: number; start: number } };
const apply = (text: string, edits: Edit[]) => {
  const lines = splitLines(text);
  for (const e of [...edits].sort((a, b) => b.line - a.line || b.start - a.start)) {
    const from = e.from ?? e;
    const written = lines[from.line].slice(0, from.start) + e.text + lines[e.line].slice(e.end);
    lines.splice(from.line, e.line - from.line + 1, ...written.split("\n"));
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
  assert.equal(apply(text, edits), "An info card, two Info cards and a pop-up.\nINFO CARD here; `hover card` is a mention.");
});

// P98: the article before a place suits the new term.

test("takesAn goes by sound where spelling says otherwise", () => {
  for (const w of ["info card", "hour log", "honest broker", "MCP server", "SQL view", "X server", "8-ball", "unused flag", "unimplemented stub", "update"]) assert.ok(takesAn(w), w);
  for (const w of ["hover card", "user", "unit", "unique key", "utility", "one-off", "European", "URL", "UI", "card", "1x"]) assert.ok(!takesAn(w), w);
});

test("a rename writes the article before a place to suit the new term", () => {
  const rename = (text: string, to: string) => apply(text, renameEdits(splitLines(text), placesIn(text), card, to));
  assert.equal(rename("A hover card and a hover card.", "info card"), "An info card and an info card.");
  assert.equal(rename("A HOVER CARD.", "info card"), "AN INFO CARD.");
  assert.equal(rename("Two hover cards, a new hover card, the hover card.", "info card"), "Two info cards, a new info card, the info card.");
  assert.equal(rename("Wrapped at a\nhover card here.", "info card"), "Wrapped at an\ninfo card here.");
  assert.equal(rename("An hover card, a hover card.", "user card"), "A user card, a user card.");
  assert.equal(rename("A hover card.", "help card"), "A help card.");
  assert.equal(rename("`a` hover card\n# Title a\nhover card", "info card"), "`a` info card\n# Title a\ninfo card");
  const edits = renameEdits(splitLines("Wrapped at a\nhover card."), placesIn("Wrapped at a\nhover card."), card, "info card");
  assert.deepEqual(edits.map((e) => [e.from, e.line, e.start, e.group]), [[{ line: 0, start: 11 }, 1, 0, "places"]]);
});

test("the article before a code name in a comment follows the line's comment", () => {
  const text = "// make a hoverCard, or a\n// hover card, not a myHoverCard\nconst x = 1;";
  const named = nameRules(ruleList);
  const found = scan(ruleList, lineComments(text, "//"));
  const inNames = findInNames(named, found);
  const hits = [...found.hits, ...inNames.hits, ...inflectedUses(inNames.near)];
  assert.equal(apply(text, renameEdits(splitLines(text), hits, card, "info card")), "// make an infoCard, or an\n// info card, not a myInfoCard\nconst x = 1;");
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

// P97: the files and folders named after the term are renamed too, and the paths to them.

const named = nameRules(ruleList);
const fileName = (name: string, folder = false) => renamedFileName(named, name, "hover card", "info card", folder);

test("a file's name is renamed in its own style, its extensions kept", () => {
  assert.equal(fileName("hoverCard.ts"), "infoCard.ts");
  assert.equal(fileName("hoverCard.test.ts"), "infoCard.test.ts");
  assert.equal(fileName("HoverCard.tsx"), "InfoCard.tsx");
  assert.equal(fileName("hover_cards.py"), "info_cards.py");
  assert.equal(fileName("HOVER_CARD.md"), "INFO_CARD.md");
  assert.equal(fileName("hover-card.md"), "info-card.md");
  assert.equal(fileName("why-hover-cards-wait.md"), "why-info-cards-wait.md");
  assert.equal(fileName("hover-card", true), "info-card");
  assert.equal(fileName("hover.card"), undefined, "two pieces of a name are not one");
  assert.equal(fileName("cards.ts"), undefined);
  assert.equal(fileName("popUp.ts"), undefined, "a retired word is not the term");
  // One word: the name's only part.
  const box: TermEntry = { id: 3, status: "settled", idea: "A box", rec: "diagram", term: "diagram", words: ["diagram"] };
  assert.equal(renamedFileName(nameRules(rules([box])), "diagrams.ts", "diagram", "drawing", false), "drawings.ts");
});

test("fileMoves moves each file to its final path, and leaves ADRs and taken names", () => {
  const paths = [
    "src/core/hoverCard.ts",
    "test/hoverCard.test.ts",
    "src/hover-card/hover-card-text.ts",
    "src/hover-card/index.ts",
    "docs/decisions/20261208-160129-every-hover-card-is-drawn-by-the-same-code.md",
    "lib/hoverCard.ts",
    "lib/infoCard.ts",
  ];
  const { moves, taken } = fileMoves(paths, named, "hover card", "info card");
  assert.deepEqual(moves, [
    { from: "src/core/hoverCard.ts", to: "src/core/infoCard.ts", folder: false },
    { from: "src/hover-card/hover-card-text.ts", to: "src/info-card/info-card-text.ts", folder: false },
    { from: "src/hover-card/index.ts", to: "src/info-card/index.ts", folder: false },
    { from: "test/hoverCard.test.ts", to: "test/infoCard.test.ts", folder: false },
    { from: "src/hover-card", to: "src/info-card", folder: true },
  ]);
  assert.deepEqual(taken, [{ from: "lib/hoverCard.ts", to: "lib/infoCard.ts" }]);
  assert.equal(movedPath("src/hover-card/hover-card-text.ts", moves), "src/info-card/info-card-text.ts");
  assert.equal(movedPath("src/hover-card/index.ts", moves), "src/info-card/index.ts");
  assert.equal(movedPath("src/hover-card", moves), "src/info-card");
  assert.equal(movedPath("src/core/other.ts", moves), undefined);
  // A folder whose new name is taken keeps its name, and its files stay in it.
  const kept = fileMoves(["a/hover-card/x.ts", "a/info-card/y.ts"], named, "hover card", "info card");
  assert.deepEqual(kept, { moves: [], taken: [{ from: "a/hover-card", to: "a/info-card" }] });
});

test("pathEdits rewrites links, paths in inline code and words in code fences, in their own form", () => {
  const paths = ["src/core/hoverCard.ts", "src/hover-card/index.ts", "docs/guide.md", "README.md"];
  const { moves } = fileMoves(paths, named, "hover card", "info card");
  const known = knownPaths(paths);
  const doc = [
    "See [the card](../src/core/hoverCard.ts#L3) and [root](/src/core/hoverCard.ts).",
    "Drawn in `src/core/hoverCard.ts:12`, beside `src/hover-card/`.",
    "Not `hoverCard.ts` here, nor `hover card`, nor [elsewhere](https://x.y/hoverCard.ts).",
    "```bash",
    "cat src/core/hoverCard.ts ../src/core/hoverCard.ts hoverCard.ts",
    'ls "src/hover-card/" && grep x src/core/hoverCard.tsx',
    "```",
    "[ref]: <../src/hover-card/index.ts>",
    "`[a](../src/core/hoverCard.ts)`",
  ].join("\n");
  const edits = pathEdits(doc, "docs/guide.md", known, moves);
  assert.equal(
    apply(doc, edits),
    [
      "See [the card](../src/core/infoCard.ts#L3) and [root](/src/core/infoCard.ts).",
      "Drawn in `src/core/infoCard.ts:12`, beside `src/info-card/`.",
      "Not `hoverCard.ts` here, nor `hover card`, nor [elsewhere](https://x.y/hoverCard.ts).",
      "```bash",
      "cat src/core/infoCard.ts ../src/core/hoverCard.ts hoverCard.ts",
      'ls "src/info-card/" && grep x src/core/hoverCard.tsx',
      "```",
      "[ref]: <../src/info-card/index.ts>",
      "`[a](../src/core/hoverCard.ts)`",
    ].join("\n"),
  );
  assert.ok(edits.every((e) => e.group === "paths"));
  assert.deepEqual(pathEdits("[x](src/core/hoverCard.ts)", "docs/decisions/20261208-160129-x.md", known, moves), [], "an ADR is left as it is");
});

test("a word naming a file that keeps its name is not renamed", () => {
  const paths = ["src/hoverCard.ts", "src/hoverCards.ts", "src/infoCards.ts", "src/hover-card/index.ts"];
  const { moves, taken } = fileMoves(paths, named, "hover card", "info card");
  assert.deepEqual(taken, [{ from: "src/hoverCards.ts", to: "src/infoCards.ts" }]);
  const known = knownPaths(paths);
  const at = (line: string, word: string) => ({ line: 0, start: line.indexOf(word), end: line.indexOf(word) + word.length, text: "", group: "places" as const });
  const kept = (line: string, word: string) => namesKeptFile(line, at(line, word), known, moves);
  assert.ok(kept("// so hoverCards.ts cannot become it.", "hoverCards"), "its new name is taken");
  assert.ok(kept("// see (src/hoverCards.ts:3)", "hoverCards"));
  assert.ok(!kept("// drawn by hoverCard.ts", "hoverCard"), "it moves, so its new name is right");
  assert.ok(!kept("// in ./hover-card/index.ts", "hover-card"), "its folder moves");
  assert.ok(!kept("// the hoverCards list", "hoverCards"), "a code name, not a file");
  assert.ok(!kept("// hoverCards.tsx", "hoverCards"), "no such file");
});

test("importPathEdits writes the paths into a renamed folder, and leaves a file that stays in its folder to the language", () => {
  const paths = ["src/main.ts", "src/hoverCard.ts", "src/hover-card/hover-card-text.ts", "src/hover-card/index.ts", "src/hover-card/util.ts", "lib/x.ts"];
  const { moves } = fileMoves(paths, named, "hover card", "info card");
  const known = knownPaths(paths);
  const main = [
    'import { a } from "./hover-card/index";',
    "import { b } from './hover-card/hover-card-text.ts';",
    'import { c } from "./hover-card/util.js";',
    'import { d } from "./hover-card";',
    'import { e } from "./hoverCard";',
    'import { f } from "hover-card";',
    'const g = "./hover-card/missing";',
  ].join("\n");
  assert.equal(
    apply(main, importPathEdits(main, "src/main.ts", known, moves)),
    [
      'import { a } from "./info-card/index";',
      "import { b } from './info-card/info-card-text.ts';",
      'import { c } from "./info-card/util.js";',
      'import { d } from "./info-card";',
      'import { e } from "./hoverCard";',
      'import { f } from "hover-card";',
      'const g = "./hover-card/missing";',
    ].join("\n"),
  );
  // Inside the moved folder, by its old place: a sibling, and a way out and back in.
  const index = ['import { t } from "./hover-card-text";', 'import { m } from "../hover-card/util";', 'import { x } from "../../lib/x";'].join("\n");
  assert.equal(
    apply(index, importPathEdits(index, "src/hover-card/index.ts", known, moves)),
    ['import { t } from "./info-card-text";', 'import { m } from "../info-card/util";', 'import { x } from "../../lib/x";'].join("\n"),
  );
  assert.ok(importPathEdits(main, "src/main.ts", known, moves).every((e) => e.group === "imports"));
});
