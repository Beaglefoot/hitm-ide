import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canRetire,
  editDistance,
  findNear,
  inflectedUses,
  type NearHit,
  nearHints,
  nearMessage,
  nearReplacement,
  nearRules,
  retireTitle,
  stem,
  wordToRetire,
} from "../src/core/nearMatch.ts";
import { looksPlural, pluralize, rules, scan } from "../src/core/termMatch.ts";
import type { TermEntry } from "../src/core/types.ts";

const card: TermEntry = {
  id: 1,
  status: "settled",
  idea: "The small card over a term",
  rec: "hover card",
  term: "hover card",
  words: ["hover card", "pop-up", "hover summary"],
};
const diagram: TermEntry = { id: 2, status: "settled", idea: "A drawing", rec: "diagram", term: "diagram", words: ["diagram", "picture"] };
const view: TermEntry = {
  id: 3,
  status: "settled",
  idea: "A named set of features",
  rec: "feature view",
  term: "feature view",
  words: ["feature view", "feature set", "набор* фич*", "группа признаков"],
};
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "composer", term: "", words: ["composer", "message box"] };
const gone: TermEntry = { id: 7, status: "dismissed", idea: "", rec: "", term: "", words: ["baseline"] };
const ruleList = rules([card, diagram, view, open, gone]);
const nearList = nearRules(ruleList);

const near = (text: string, path?: string) => findNear(nearList, scan(ruleList, text, path), path);
const found = (text: string) => near(text).map((h) => [h.matched, h.word, h.kind]);

test("inflections are found with the stemmer, in English and Russian", () => {
  assert.deepEqual(found("Two hover summaries, three Pop-ups and some pictures."), [
    ["hover summaries", "hover summary", "inflection"],
    ["Pop-ups", "pop-up", "inflection"],
    ["pictures", "picture", "inflection"],
  ]);
  assert.deepEqual(found("Две группы признаков."), [["группы признаков", "группа признаков", "inflection"]]);
});

test("typos are found by edit distance, in words of five letters or more", () => {
  assert.deepEqual(found("A diagarm, a hover crad, a diagrma."), [
    ["diagarm", "diagram", "typo"],
    ["diagrma", "diagram", "typo"],
  ]);
  // "crad" has four letters; "comopser" is a swap, one edit.
  assert.deepEqual(found("The comopser."), [["comopser", "composer", "typo"]]);
  assert.deepEqual(found("A diaxxam."), []);
  // Stems are not compared for typos: "discuss" and "dismissal" stem to "discuss" and "dismiss".
  const dismissal = rules([{ ...open, words: ["dismissal"] }]);
  assert.deepEqual(findNear(nearRules(dismissal), scan(dismissal, "Discuss it.")), []);
});

test("words of nine letters or more may have two typos", () => {
  const long = nearRules(rules([{ ...open, words: ["side discussion"] }]));
  const typos = (text: string) => findNear(long, scan(rules([{ ...open, words: ["side discussion"] }]), text)).map((h) => h.matched);
  assert.deepEqual(typos("a side dicsusion"), ["side dicsusion"]);
  assert.deepEqual(typos("a side dixxuxion"), []);
});

test("a near match differs in one typo at most; separators must match", () => {
  assert.deepEqual(found("hovre summray"), []);
  assert.deepEqual(found("hover-summaries"), []);
  assert.deepEqual(found("hover\n summaries"), []);
  assert.deepEqual(found("hover   summaries"), [["hover   summaries", "hover summary", "inflection"]]);
});

test("exact matches come first, and a word with a * matches only as terms reads it", () => {
  assert.deepEqual(found("A hover card, a pop-up, наборы фичей."), []);
  assert.deepEqual(found("`hover summaries` and > not here"), []);
});

test("an inflection is preferred to a typo, and dismissed entries are left out", () => {
  // "cards" is an inflection of "card"; a typo of nothing else claims it first.
  assert.deepEqual(found("hover cards"), [["hover cards", "hover card", "inflection"]]);
  assert.deepEqual(found("baselines"), []);
});

test("hints: a retired word inflected or misspelt, any word misspelt; not an inflected term", () => {
  const hints = (text: string) => nearHints(near(text)).map((h) => h.matched);
  assert.deepEqual(hints("Hover cards, hover summaries, a diagarm, composers, the comopser."), ["hover summaries", "diagarm", "comopser"]);
});

test("an inflection of a term or an open word reads as its word; of a retired word it stays a hint", () => {
  const uses = (text: string) => inflectedUses(near(text)).map((h) => [h.matched, h.word]);
  assert.deepEqual(uses("Hover cards, hover summaries, two diagrams, composers, a diagarm."), [
    ["Hover cards", "hover card"],
    ["diagrams", "diagram"],
    ["composers", "composer"],
  ]);
});

test("without typos only inflections are looked for", () => {
  const hits = findNear(nearList, scan(ruleList, "Two diagrams and a diagarm."), undefined, false);
  assert.deepEqual(hits.map((h) => h.matched), ["diagrams"]);
});

test("stems are the ones the terms tool gives: test/stems.json, which its tests read too", () => {
  // The `terms` tool rewrites these stemmers in Python and checks them against a copy
  // of this file (stems.json beside its tests). A change here means one there.
  const cases = JSON.parse(readFileSync(new URL("./stems.json", import.meta.url), "utf8")) as Record<string, Record<string, string>>;
  for (const [lang, words] of Object.entries(cases)) {
    const wrong = Object.entries(words).filter(([word, want]) => stem(word) !== want);
    assert.deepEqual(wrong.slice(0, 5), [], `${lang}: ${wrong.length} stems differ`);
  }
});

test("a place marked not this idea here by its text is left out", () => {
  const marked: TermEntry = { ...card, notHere: [{ path: "a.md", word: "cover card", near: "A cover card is on the book" }] };
  const list = rules([marked]);
  const text = "A cover card is on the book.\nA cover card again.";
  const at = (path?: string) => findNear(nearRules(list), scan(list, text, path), path).map((h) => h.line);
  assert.deepEqual(at(), [0, 1]);
  assert.deepEqual(at("a.md"), [1]);
  assert.deepEqual(at("b.md"), [0, 1]);
});

const hit = (text: string): NearHit => {
  const [h] = near(text);
  assert.ok(h, `no near match in ${text}`);
  return h;
};

test("messages name the word it looks like, and the term for a retired one", () => {
  assert.equal(nearMessage(hit("hover summaries")), `"hover summaries" looks like "hover summary", retired: use "hover card" (T1)`);
  assert.equal(nearMessage(hit("a diagarm")), `"diagarm" looks like "diagram" (T2)`);
});

test("replace writes the term for a retired word, keeping an English plural and a capital", () => {
  const fix = (text: string) => {
    const h = hit(text);
    const f = nearReplacement(h);
    return text.slice(0, f.start) + f.text + text.slice(f.end);
  };
  assert.equal(fix("Hover summaries here"), "Hover cards here");
  assert.equal(fix("two pop-ups"), "two hover cards");
  assert.equal(fix("a picutre"), "a diagram");
  // Parts shorter than five letters get no typos.
  assert.deepEqual(found("a pop-op"), []);
  assert.equal(fix("Pictures"), "Diagrams");
  assert.equal(fix("Две группы признаков"), "Две feature view");
});

test("replace puts a misspelt term or open word right, one token only", () => {
  const fix = (text: string) => {
    const f = nearReplacement(hit(text));
    return text.slice(0, f.start) + f.text + text.slice(f.end);
  };
  assert.equal(fix("A Diagarm."), "A Diagram.");
  assert.equal(fix("two diagarms"), "two diagrams");
  assert.equal(fix("the comopsers"), "the composers");
  assert.equal(nearReplacement(hit("a cover card")).reads, "hover card");
});

test("pluralize and editDistance", () => {
  assert.deepEqual(["hover card", "box", "entry", "day", "match"].map(pluralize), ["hover cards", "boxes", "entries", "days", "matches"]);
  assert.equal(pluralize("фича"), "фича");
  assert.deepEqual(["pop-ups", "summaries", "focus", "class", "analysis", "us", "фичи"].map(looksPlural), [true, true, false, false, false, false, false]);
  assert.equal(editDistance("diagram", "diagarm", 2), 1);
  assert.equal(editDistance("kitten", "sitting", 2), 3);
  assert.equal(editDistance("abc", "abcdef", 1), 2);
});

test("the word to add keeps what is written, less a sentence's capital", () => {
  assert.equal(wordToRetire("Hover\n  summaries"), "hover summaries");
  assert.equal(wordToRetire("APIs"), "APIs");
  assert.equal(wordToRetire("Наборы фичей"), "наборы фичей");
});

test("only an inflection of a retired word can be retired too, and its title says what it does", () => {
  assert.equal(canRetire(hit("Hover summaries")), true);
  assert.equal(retireTitle(hit("Hover summaries")), `Retire "hover summaries" too, for "hover card" (T1)`);
  assert.equal(canRetire(hit("a diagarm")), false);
  assert.equal(canRetire(hit("a pictrue")), false);
});
