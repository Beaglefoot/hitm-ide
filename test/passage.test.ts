import { test } from "node:test";
import assert from "node:assert/strict";
import { findPassage } from "../src/core/passage.ts";

test("a passage inside one text node", () => {
  assert.deepEqual(findPassage(["The cache is warm."], "cache is"), {
    start: { node: 0, offset: 4 },
    end: { node: 0, offset: 12 },
  });
});

test("a passage that crosses a term link and inline code", () => {
  // "Show the " <hover card> " on " <code>mark</code> " elements."
  const texts = ["Show the ", "hover card", " on ", "mark", " elements."];
  assert.deepEqual(findPassage(texts, "the hover card on mark"), {
    start: { node: 0, offset: 5 },
    end: { node: 3, offset: 4 },
  });
});

test("a passage across paragraphs, where the selection has line breaks the nodes lack", () => {
  const texts = ["First paragraph ends here.", "Second one starts."];
  assert.deepEqual(findPassage(texts, "ends here.\n\nSecond"), {
    start: { node: 0, offset: 16 },
    end: { node: 1, offset: 6 },
  });
});

test("a quote that is not there, or is only whitespace", () => {
  assert.equal(findPassage(["Some text."], "other text"), undefined);
  assert.equal(findPassage(["Some text."], " \n "), undefined);
});
