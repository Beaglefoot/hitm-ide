import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DocumentIndex, itemPrefixes, mergeItems, parseMarkdown, slug, splitNeeds } from "../src/core/documents.ts";
import { documentCard } from "../webview/cards.ts";
import { DocumentStore, markdownFiles } from "../src/core/documentStore.ts";

const items = (file: string, text: string) => parseMarkdown(file, `/p/${file}`, text);
const keys = (file: string, text: string) => items(file, text).map((i) => i.key);

test("numbered items: key, text, ticked or not, and the heading they sit under", () => {
  const text = [
    "# Plan",
    "",
    "## [Conversation panel](DESIGN.md#conversation-panel)",
    "",
    "- [x] P1: Panel talking to Claude",
    "- [ ] P13: Outline of the conversation ([outline](DESIGN.md#outline))",
    "- P20: No checkbox",
    "- [ ] P013: Defined again, so ignored",
    "Not an item P2: in a sentence",
  ].join("\n");
  const found = items("PLAN.md", text).filter((i) => !i.key.includes("#"));
  assert.deepEqual(
    found.map((i) => [i.key, i.line, i.done, i.context]),
    [
      ["P1", 5, true, "Conversation panel"],
      ["P13", 6, false, "Conversation panel"],
      ["P20", 7, undefined, "Conversation panel"],
    ],
  );
  assert.equal(found[1].text, "Outline of the conversation ([outline](DESIGN.md#outline))");
  assert.equal(found[0].path, "/p/PLAN.md");
});

test("(needs: …) at an item's end becomes its needs and leaves its text", () => {
  assert.deepEqual(splitNeeds("Go to definition (needs: P26, P032,P39)"), { text: "Go to definition", needs: ["P26", "P32", "P39"] });
  assert.deepEqual(splitNeeds("Hover cards ([index](DESIGN.md#index)) (needs: P26)"), {
    text: "Hover cards ([index](DESIGN.md#index))",
    needs: ["P26"],
  });
  // Only at the end, and only keys.
  assert.deepEqual(splitNeeds("(needs: P26) then more"), { text: "(needs: P26) then more" });
  assert.deepEqual(splitNeeds("Archive (needs: the index)"), { text: "Archive (needs: the index)" });
  const found = items("PLAN.md", "- [ ] P1: a\n- [x] P2: b\n- [ ] P3: c (needs: P1, P2)");
  assert.deepEqual(found.map((i) => [i.key, i.text, i.needs]), [
    ["P1", "a", undefined],
    ["P2", "b", undefined],
    ["P3", "c", ["P1", "P2"]],
  ]);
});

test("an item's card lists what it needs, and says when it is ready", () => {
  const plan = new DocumentIndex(items("PLAN.md", "- [ ] P1: a\n- [x] P2: b\n- [ ] P3: c (needs: P1, P2)\n- [ ] P4: d (needs: P2)\n- [ ] P5: e (needs: P9)"));
  const card = (key: string) => documentCard(plan.get(key)!, (k) => plan.get(k));
  assert.match(card("P3"), /Needs:.*P1<\/button> a <span class="badge open">to do.*P2<\/button> b <span class="badge decided">done/);
  assert.match(card("P3"), /Waits for P1\./);
  assert.match(card("P4"), /Ready/);
  assert.match(card("P5"), /P9 <span class="badge missing">not found.*Waits for P9\./);
  assert.doesNotMatch(card("P1"), /Needs:/);
});

test("a prefix counts only with three items in one file, and never D, T, M or S", () => {
  assert.deepEqual(keys("a.md", "- Q1: one\n- Q2: two"), []);
  assert.deepEqual(keys("a.md", "- Q1: one\n- Q2: two\n- Q3: three"), ["Q1", "Q2", "Q3"]);
  assert.deepEqual(keys("a.md", "- D1: a\n- D2: b\n- D3: c\n- T1: a\n- T2: b\n- T3: c"), []);
  // Lower case, a number in the middle of a word, or no separator: not items.
  assert.deepEqual(keys("a.md", "- p1: a\n- p2: b\n- p3: c\n- P1x: a\n- P2 text\n- P3"), []);
});

test("headings: keyed by file and anchor, numbered when repeated, with the section's first paragraph", () => {
  const text = [
    "# Design",
    "",
    "## References in text",
    "",
    "| Form | Means |",
    "",
    "## Outline",
    "The conversation's flow",
    "at a glance.",
    "",
    "```markdown",
    "# Not a heading",
    "```",
    "## Outline",
    "### `[[S1]]` cards & links",
  ].join("\n");
  const found = items("DESIGN.md", text);
  assert.deepEqual(
    found.map((i) => [i.key, i.line]),
    [
      ["DESIGN.md#design", 1],
      ["DESIGN.md#references-in-text", 3],
      ["DESIGN.md#outline", 7],
      ["DESIGN.md#outline-1", 14],
      ["DESIGN.md#s1-cards--links", 15],
    ],
  );
  // A table is not an opening sentence.
  assert.equal(found[1].context, undefined);
  assert.equal(found[2].context, "The conversation's flow at a glance.");
});

test("slug drops punctuation and links, keeps letters of any script", () => {
  assert.equal(slug("References in text"), "references-in-text");
  assert.equal(slug("[Side discussions](DESIGN.md#side-discussions)"), "side-discussions");
  assert.equal(slug("Термины и решения"), "термины-и-решения");
});

test("an item two files define keeps the first file's, and names the other", () => {
  const three = "- P1: a\n- P2: b\n- P3: c";
  const merged = mergeItems([items("PLAN.md", three), items("old/PLAN.md", `${three}\n- P4: d`)]);
  const p1 = merged.find((i) => i.key === "P1")!;
  assert.equal(p1.file, "PLAN.md");
  assert.deepEqual(p1.also, [{ file: "old/PLAN.md", path: "/p/old/PLAN.md", line: 1 }]);
  assert.equal(merged.find((i) => i.key === "P4")?.file, "old/PLAN.md");
  assert.deepEqual(itemPrefixes(merged), [{ prefix: "P", files: ["PLAN.md", "old/PLAN.md"] }]);
});

test("the index: files by path or by a name only one file has; item and heading keys", () => {
  const index = new DocumentIndex(
    mergeItems([
      items("DESIGN.md", "# Outline"),
      items("docs/api.md", "# Auth"),
      items("a/README.md", "# Setup"),
      items("b/README.md", "# Setup"),
      items("PLAN.md", "- P1: a\n- P2: b\n- P13: c\n- ADR1: x\n- ADR2: y\n- ADR3: z"),
    ]),
  );
  assert.equal(index.file("DESIGN"), "DESIGN.md");
  assert.equal(index.file("./DESIGN.md"), "DESIGN.md");
  assert.equal(index.file("api"), "docs/api.md");
  assert.equal(index.file("README"), undefined);
  assert.equal(index.file("a/README.md"), "a/README.md");
  assert.deepEqual(index.prefixes, ["ADR", "P"]);
  assert.equal(index.itemKey("p013"), "P13");
  assert.equal(index.itemKey("ADR2"), "ADR2");
  assert.equal(index.itemKey("Q1"), undefined);
  assert.equal(index.headingKey("DESIGN", "Outline"), "DESIGN.md#outline");
  assert.equal(index.headingKey("gone.md", "x"), "gone.md#x");
  assert.equal(index.headingKey("gone", "x"), undefined);
  assert.deepEqual(index.lookedIn("P99"), ["PLAN.md"]);
  assert.deepEqual(index.lookedIn("DESIGN.md#nothing"), ["DESIGN.md"]);
});

test("the store reads a project's Markdown files, skipping what git ignores, and rereads only what changed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hitm-docs-"));
  mkdirSync(join(dir, "docs"));
  mkdirSync(join(dir, "node_modules"));
  writeFileSync(join(dir, "PLAN.md"), "# Plan\n- P1: a\n- P2: b\n- P3: c\n");
  writeFileSync(join(dir, "docs", "api.md"), "# Auth\n");
  writeFileSync(join(dir, "node_modules", "x.md"), "# Vendored\n");
  writeFileSync(join(dir, "notes.txt"), "# Not Markdown\n");
  // Not a git repository: a walk, which skips node_modules.
  assert.deepEqual(await markdownFiles(dir), ["PLAN.md", "docs/api.md"]);
  const store = new DocumentStore(dir);
  const first = await store.read();
  assert.deepEqual(first.map((i) => i.key), ["PLAN.md#plan", "P1", "P2", "P3", "docs/api.md#auth"]);
  writeFileSync(join(dir, "docs", "api.md"), "# Auth\n## Tokens\n");
  const second = await store.read();
  assert.ok(second.some((i) => i.key === "docs/api.md#tokens"));
});

test("this repo's own PLAN.md and DESIGN.md read cleanly", async () => {
  const index = new DocumentIndex(await new DocumentStore(process.cwd()).read());
  const p1 = index.get("P1");
  assert.equal(p1?.file, "PLAN.md");
  assert.ok(p1?.done);
  assert.equal(p1?.context, "Conversation panel");
  assert.ok(index.get("DESIGN.md#references-in-text"));
  // Every DESIGN.md link in PLAN.md points at a heading that exists.
  const plan = index.items.filter((i) => i.file === "PLAN.md").map((i) => i.text).join("\n");
  const linked = [...plan.matchAll(/\(DESIGN\.md#([\w-]+)\)/g)].map((m) => `DESIGN.md#${m[1]}`);
  assert.deepEqual(linked.filter((k) => !index.get(k)), []);
});
