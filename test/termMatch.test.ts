import { test } from "node:test";
import assert from "node:assert/strict";
import {
  charColumn,
  entryInGlossary,
  entryInList,
  findWords,
  glossaryPath,
  hitAt,
  hoverMarkdown,
  spreads,
  indexedFiles,
  near,
  prose,
  replacement,
  retiredHits,
  retiredMessage,
  rules,
  semanticTokens,
  decodeTokens,
  encodeTokens,
  TOKEN_TYPES,
  tokenType,
} from "../src/core/termMatch.ts";
import type { TermEntry } from "../src/core/types.ts";

const card: TermEntry = {
  id: 1,
  status: "settled",
  idea: "The small card over a term",
  rec: "hover card",
  term: "hover card",
  words: ["pop-up", "hover card"],
};
const view: TermEntry = { id: 2, status: "settled", idea: "A view of features", rec: "feature view", term: "feature view", words: ["view", "feature view"] };
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "foo", term: "", words: ["foo", "bar"] };
const gone: TermEntry = { id: 7, status: "dismissed", idea: "", rec: "", term: "", words: ["baz"] };
const all = rules([card, view, open, gone]);

const words = (text: string) => findWords(all, text).map((h) => [h.line, h.start, h.matched, h.word]);

test("prose blanks fences, inline code and quotes, keeping positions", () => {
  const text = "a `pop-up` b\n```\npop-up\n```\n> pop-up\n~~~~\n~~~\npop-up\n~~~~\nend";
  const lines = prose(text);
  assert.deepEqual(lines.map((l) => l.trim()), ["a" + " ".repeat(10) + "b", "", "", "", "", "", "", "", "", "end"]);
  assert.equal(lines[2].length, "pop-up".length);
});

test("words match whole, any case and spacing, the retired ones too", () => {
  assert.deepEqual(words("Hover  cards? no: a Hover card, a pop-up."), [
    [0, 20, "Hover card", "hover card"],
    [0, 34, "pop-up", "pop-up"],
  ]);
});

test("a longer word wins over a shorter one inside it", () => {
  assert.deepEqual(words("the feature view and a view"), [
    [0, 4, "feature view", "feature view"],
    [0, 23, "view", "view"],
  ]);
});

test("open entries are matched, dismissed ones are not", () => {
  assert.deepEqual(words("foo bar baz"), [
    [0, 0, "foo", "foo"],
    [0, 4, "bar", "bar"],
  ]);
});

test("the hit under a position includes its end", () => {
  const hits = findWords(all, "x pop-up y");
  assert.equal(hitAt(hits, 0, 2)?.word, "pop-up");
  assert.equal(hitAt(hits, 0, 8)?.word, "pop-up");
  assert.equal(hitAt(hits, 0, 9), undefined);
  assert.equal(hitAt(hits, 1, 2), undefined);
});

test("the card names the term, a retired word, or an open entry's recommendation", () => {
  assert.equal(
    hoverMarkdown({ entry: card, word: "hover card", matched: "Hover card" }, { places: 3, files: 1 }),
    "**hover card** · T1\n\nThe small card over a term\n\nNot: `pop-up`\n\n3 places in 1 file",
  );
  assert.match(hoverMarkdown({ entry: card, word: "pop-up", matched: "Pop-up" }), /^`Pop-up` is retired: use \*\*hover card\*\* · T1\n/);
  const limit: TermEntry = { id: 3, status: "settled", idea: "", rec: "rate limit", term: "rate limit", words: ["rate limit", "throttle*"] };
  assert.match(hoverMarkdown({ entry: limit, word: "throttle*", matched: "throttles" }), /^`throttles` is retired/);
  assert.equal(
    hoverMarkdown({ entry: open, word: "bar", matched: "bar" }),
    "**foo** · T6 · open, recommended, not settled\n\ntest idea\n\nOther words: `bar`",
  );
});

test("an entry is found in the term list by its key", () => {
  const list = JSON.stringify({ version: 2, entries: { foo: { words: ["foo"] }, "hover card": { words: ["pop-up"] } } }, null, 2);
  const lines = list.split("\n");
  const at = entryInList(list, card)!;
  assert.equal(lines[at.line].slice(at.start, at.end), '"hover card"');
  assert.equal(lines[entryInList(list, open)!.line].trim(), '"foo": {');
  assert.equal(entryInList("{}", card), undefined);
});

test("in the glossary, a heading naming the term wins over an earlier mention", () => {
  const glossary = "# Glossary\n\nA hover card shows.\n\n## Hover card\n\nThe card.\n";
  const at = entryInGlossary(glossary, findWords(all, glossary), card)!;
  assert.deepEqual(at, { line: 4, start: 3, end: 13 });
  assert.deepEqual(entryInGlossary("Hover card: the card.", findWords(all, "Hover card: the card."), card), { line: 0, start: 0, end: 10 });
  assert.equal(entryInGlossary("## foo", findWords(all, "## foo"), open), undefined);
});

test("the index names the files an entry's words appear in", () => {
  const terms = (hits: unknown[][]) => ({ places: { terms: { key: "", hits } } });
  const index = JSON.stringify({
    providers: { terms: { version: 1, key: "k", state: { glossary: { path: "GLOSSARY.md" } } } },
    files: {
      "a.md": terms([[1, 0, "Hover card", "hover card"], [2, 0, "view", "view"]]),
      "b.md": terms([[1, 0, "pop-up", "pop-up"], [3, 0, "pop-up", "pop-up"]]),
      "c.md": terms([]),
    },
  });
  assert.deepEqual([...indexedFiles(index, card.words)], [["a.md", 1], ["b.md", 2]]);
  assert.equal(indexedFiles("{", card.words).size, 0);
  assert.equal(glossaryPath(index), "GLOSSARY.md");
  assert.equal(glossaryPath(JSON.stringify({ providers: { terms: { state: { glossary: {} } } } })), "");
});

test("each word is coloured by kind: a term, a retired word, an open entry's word", () => {
  const hits = findWords(all, "a hover card, a pop-up\nand foo");
  assert.deepEqual(hits.map(tokenType), ["hitmTerm", "hitmRetiredWord", "hitmOpenWord"]);
});

test("semantic tokens are encoded relative to the token before", () => {
  const hits = findWords(all, "a hover card, a pop-up\n\n  foo");
  const [term, retired, open] = TOKEN_TYPES.map((t) => TOKEN_TYPES.indexOf(t));
  assert.deepEqual(semanticTokens(hits), [
    0, 2, 10, term, 0,
    0, 14, 6, retired, 0,
    2, 2, 3, open, 0,
  ]);
  assert.deepEqual(semanticTokens([]), []);
});

test("near keeps up to four words on each side of a place, on its line, as terms records it", () => {
  const line = "The build prints a warning when the cache is stale.";
  assert.equal(near(line, 19, 26), "The build prints a warning when the cache is");
  assert.equal(near("a  hover\tcard!", 3, 13), "a hover card");
});

test("a place marked not this idea here is left out in its file only, while the words around it stay", () => {
  const marked: TermEntry = { ...card, notHere: [{ path: "docs/api.md", word: "pop-up", near: "The build shows a POP-UP when the cache is" }] };
  const list = rules([marked]);
  const text = "Intro.\nThe build shows a pop-up when the cache is stale.\nA pop-up here.";
  const at = (path?: string) => findWords(list, text, path).map((h) => [h.line, h.matched]);
  assert.deepEqual(at("docs/api.md"), [[2, "pop-up"]]);
  assert.deepEqual(at("docs/other.md"), [[1, "pop-up"], [2, "pop-up"]]);
  assert.deepEqual(at(), [[1, "pop-up"], [2, "pop-up"]]);
  const rewritten = "The build shows a loud pop-up when the cache is stale.";
  assert.equal(findWords(list, rewritten, "docs/api.md").length, 1);
});

test("retired words are flagged; terms and open entries' words are not", () => {
  const hits = retiredHits(findWords(all, "A Pop-up, a hover card, a foo and a\nview here."));
  assert.deepEqual(hits.map((h) => [h.line, h.start, h.matched]), [[0, 2, "Pop-up"], [1, 0, "view"]]);
  assert.equal(retiredMessage(hits[0]), '"Pop-up" is retired: use "hover card" (T1)');
});

test("a replacement keeps the capital the retired word started with", () => {
  assert.equal(replacement("Pop-up", "hover card"), "Hover card");
  assert.equal(replacement("pop-up", "hover card"), "hover card");
  assert.equal(replacement("POP-UP", "hover card"), "Hover card");
  assert.equal(replacement("pop-up", "API key"), "API key");
  assert.equal(replacement("Ёлка", "tree"), "Tree");
  assert.equal(replacement("1st", "first"), "first");
});

test("a replacement keeps an English plural", () => {
  assert.equal(replacement("Pop-ups", "hover card"), "Hover cards");
  assert.equal(replacement("hover summaries", "hover card"), "hover cards");
  assert.equal(replacement("focus", "attention"), "attention");
  assert.equal(replacement("features", "feature views"), "feature views");
});

test("the column for terms rm counts characters from 1, not UTF-16 units", () => {
  assert.equal(charColumn("a pop-up", 2), 3);
  assert.equal(charColumn("😀 pop-up", 3), 3);
});

test("spreads count each entry's places and files from the index, as the hover card's last line does", () => {
  const index = JSON.stringify({
    files: {
      "a.md": { hits: [[1, 0, "hover card", "hover card"], [2, 0, "pop-ups", "pop-up", "inflection"]] },
      "b.md": { hits: [[1, 0, "bar", "bar"]] },
    },
  });
  const reach = spreads(index, [card, open]);
  assert.deepEqual(reach.get(card.id), { places: 2, files: 1 });
  assert.deepEqual(reach.get(open.id), { places: 1, files: 1 });
  assert.equal(spreads("not json", [card]).size, 0);
});

test("semantic tokens decode back to the places they were made from", () => {
  const places = [
    { line: 0, start: 2, end: 5, type: 1 },
    { line: 0, start: 9, end: 12, type: 3 },
    { line: 4, start: 1, end: 7, type: 0 },
  ];
  assert.deepEqual(decodeTokens(encodeTokens(places)), places);
});
