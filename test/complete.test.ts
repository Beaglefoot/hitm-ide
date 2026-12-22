import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyCompletion, commandCompletions, commandList, listStep, fileCompletions, mention, mergeCompletions, refCompletions, triggerAt,
  type RefSource,
} from "../src/core/complete.ts";

test("/ completes only as the message's first word", () => {
  assert.deepEqual(triggerAt("/de", 3), { char: "/", start: 0, query: "de" });
  assert.deepEqual(triggerAt("  /", 3), { char: "/", start: 2, query: "" });
  assert.equal(triggerAt("see /dec", 8), undefined);
  assert.equal(triggerAt("/dec 3", 6), undefined);
});

test("@ completes at the start or after a space, not inside a word", () => {
  assert.deepEqual(triggerAt("@src/pa", 7), { char: "@", start: 0, query: "src/pa" });
  assert.deepEqual(triggerAt("look at @pan", 12), { char: "@", start: 8, query: "pan" });
  assert.deepEqual(triggerAt("a\n@", 3), { char: "@", start: 2, query: "" });
  assert.equal(triggerAt("me@example", 10), undefined);
  assert.equal(triggerAt("@src done", 9), undefined);
});

test("the caret's position decides, not the end of the text", () => {
  assert.deepEqual(triggerAt("@pan and more", 4), { char: "@", start: 0, query: "pan" });
});

test("a completion replaces the typed word, the rest of it after the caret too, and adds a space", () => {
  const t = triggerAt("see @pa", 7)!;
  assert.deepEqual(applyCompletion("see @pa", 7, t, "@src/panel.ts"), { text: "see @src/panel.ts ", caret: 18 });
  const mid = triggerAt("see @paXX now", 7)!;
  assert.deepEqual(applyCompletion("see @paXX now", 7, mid, "@src/panel.ts"), { text: "see @src/panel.ts now", caret: 17 });
});

test("a folder gets no space, so its files come next", () => {
  const t = triggerAt("@sr", 3)!;
  assert.deepEqual(applyCompletion("@sr", 3, t, "@src/"), { text: "@src/", caret: 5 });
});

test("a path with a space is quoted, as Claude Code reads it", () => {
  assert.equal(mention("src/panel.ts"), "@src/panel.ts");
  assert.equal(mention("docs/my notes.md"), '@"docs/my notes.md"');
});

const FILES = ["README.md", "src/panel.ts", "src/sidePanel.ts", "src/core/complete.ts", "webview/main.ts", "test/panel-like.test.ts"];

test("a file's name matches before its path, and a match at the start first", () => {
  const labels = fileCompletions(FILES, "pan").map((c) => c.label);
  assert.equal(labels[0], "src/panel.ts");
  assert.ok(labels.includes("src/sidePanel.ts"));
  assert.ok(labels.includes("test/panel-like.test.ts"));
});

test("typed letters in order match with gaps, last", () => {
  const labels = fileCompletions(FILES, "cmpl").map((c) => c.label);
  assert.deepEqual(labels, ["src/core/complete.ts"]);
});

test("folders are offered, and a query ending in / lists what is directly in that folder", () => {
  assert.ok(fileCompletions(FILES, "core").some((c) => c.kind === "folder" && c.label === "src/core/"));
  assert.deepEqual(
    fileCompletions(FILES, "src/").map((c) => c.label),
    ["src/core/", "src/panel.ts", "src/sidePanel.ts"],
  );
});

test("an empty @ lists the top level, folders first", () => {
  assert.deepEqual(fileCompletions(FILES, "").map((c) => c.label), ["src/", "test/", "webview/", "README.md"]);
});

test("choosing a file inserts @path", () => {
  assert.equal(fileCompletions(FILES, "README")[0].insert, "@README.md");
});


const SRC: RefSource = {
  decisions: [
    { id: 1, status: "decided", text: "Which database?", rec: "Postgres", answer: "Postgres" },
    { id: 2, status: "open", text: "Keep the cache?", rec: "yes", answer: "" },
  ],
  terms: [
    { id: 1, status: "settled", idea: "The card over a reference", rec: "hover card", term: "hover card", words: ["pop-up"] },
    { id: 6, status: "open", idea: "A placeholder", rec: "foo", term: "", words: ["bar"] },
    { id: 7, status: "dismissed", idea: "Gone", rec: "x", term: "", words: [] },
  ],
  messages: [{ key: "M1", text: "Plan the cache" }, { key: "M2", text: "Ship it" }],
  sides: [{ id: 1, anchorId: "r", quote: "the cache layer", mode: "fork", status: "open", messages: 2, said: [] }],
  tickets: [{ key: "PLT-12", title: "Cache eviction" }],
};

test("references insert their [[…]] form; a settled term by name, an open one by number; a ticket its key", () => {
  const insert = (q: string) => refCompletions(SRC, q)[0].insert;
  assert.equal(insert("D2"), "[[D2]]");
  assert.equal(insert("M1"), "[[M1]]");
  assert.equal(insert("S1"), "[[S1]]");
  assert.equal(insert("hover"), "[[hover card]]");
  assert.equal(insert("T6"), "[[T6]]");
  assert.equal(insert("PLT"), "PLT-12");
});

test("a term matches by its retired words; dismissed terms are left out", () => {
  assert.equal(refCompletions(SRC, "pop-up")[0].insert, "[[hover card]]");
  assert.ok(!refCompletions(SRC, "T7").some((c) => c.label === "T7" || c.detail.startsWith("T7")));
});

test("text matches only where the letters are together, and below a key match", () => {
  const cache = refCompletions(SRC, "cache").map((c) => c.label);
  assert.deepEqual(cache.sort(), ["D2", "M1", "PLT-12", "S1"].sort());
  assert.equal(refCompletions(SRC, "chc").length, 0);
});

test("a side discussion's message completes by its key, as [[S1.M2]]", () => {
  const src: RefSource = { ...SRC, messages: [{ key: "M1", text: "Plan the cache" }, { key: "S1.M2", text: "Why evict?" }] };
  assert.equal(refCompletions(src, "S1.M2")[0].insert, "[[S1.M2]]");
  assert.equal(refCompletions(src, "evict")[0].label, "S1.M2");
});

test("an empty @ puts open items and the latest messages before files, the rest after", () => {
  const refs = refCompletions(SRC, "");
  const files = fileCompletions(FILES, "");
  const labels = mergeCompletions(refs, files).map((c) => c.label);
  assert.deepEqual(labels.slice(0, 4), ["D2", "foo", "M2", "M1"]);
  assert.ok(labels.indexOf("src/") < labels.indexOf("D1"));
  assert.ok(labels.indexOf("README.md") < labels.indexOf("PLT-12"));
});

test("/ lists Claude Code's commands with the panel's own, without internal or repeated names", () => {
  const list = commandList([
    { name: "dec", description: "ledger skill", argumentHint: "[N]" },
    { name: "__remote-workflow", description: "", argumentHint: "" },
    { name: "compact", description: "Free up context", argumentHint: "<instructions>" },
    { name: "compact", description: "again", argumentHint: "" },
  ]);
  assert.deepEqual(list.map((c) => c.name), ["dec", "compact", "terms", "clear"]);
  assert.equal(list[0].description, "ledger skill");
});

test("/clear is listed as the panel runs it, a new conversation, even when Claude Code describes it", () => {
  const list = commandList([{ name: "clear", description: "Clear conversation history and free up context", argumentHint: "" }]);
  assert.deepEqual(list.map((c) => c.name), ["clear", "dec", "terms"]);
  assert.match(list[0].description, /new conversation/);
});

test("/resume is listed as the panel runs it, the session picker", () => {
  const list = commandList([{ name: "resume", description: "Resume a conversation", argumentHint: "[id]" }]);
  assert.match(list[0].description, /session picker/);
  assert.equal(list[0].argumentHint, "");
});

test("/ matches names at the start first, and inserts the command", () => {
  const cmds = commandList([
    { name: "code-review", description: "", argumentHint: "" },
    { name: "review-mr", description: "Review a merge request", argumentHint: "<MR>" },
  ]);
  const found = commandCompletions(cmds, "rev");
  assert.deepEqual(found.map((c) => c.label), ["/review-mr", "/code-review"]);
  assert.equal(found[0].insert, "/review-mr");
  assert.equal(found[0].detail, "<MR>  Review a merge request");
});

test("Down and Ctrl+N move to the next row, Up and Ctrl+P to the one before; Cmd and other keys do not", () => {
  const key = (k: string, mods: Partial<Record<"ctrlKey" | "altKey" | "metaKey" | "shiftKey", boolean>> = {}) =>
    listStep({ key: k, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });
  assert.equal(key("ArrowDown"), 1);
  assert.equal(key("ArrowUp"), -1);
  assert.equal(key("n", { ctrlKey: true }), 1);
  assert.equal(key("p", { ctrlKey: true }), -1);
  assert.equal(key("N", { ctrlKey: true }), 1);
  assert.equal(key("n", { metaKey: true }), undefined);
  assert.equal(key("n"), undefined);
  assert.equal(key("ArrowDown", { shiftKey: true }), undefined);
  assert.equal(key("c", { ctrlKey: true }), undefined);
});

test("@ completes numbered items by key and headings by text, with the file as badge", () => {
  const src: RefSource = {
    decisions: [], terms: [], messages: [], sides: [], tickets: [],
    documents: [
      { key: "P13", file: "PLAN.md", path: "/p/PLAN.md", line: 22, text: "Outline of the conversation", done: true },
      { key: "DESIGN.md#outline", file: "DESIGN.md", path: "/p/DESIGN.md", line: 349, text: "Outline" },
    ],
  };
  assert.deepEqual(
    refCompletions(src, "outl").map((c) => [c.label, c.insert, c.badge]),
    [
      ["Outline", "[[DESIGN.md#outline]]", "DESIGN.md"],
      ["P13", "P13", "PLAN.md"],
    ],
  );
  assert.equal(refCompletions(src, "P13")[0].insert, "P13");
});
