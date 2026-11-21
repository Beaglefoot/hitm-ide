import { test } from "node:test";
import assert from "node:assert/strict";
import { MARKUP_PROMPT, markupPrompt } from "../src/core/prompt.ts";

test("the markup prompt names the item prefixes the project's files define, and only those", () => {
  assert.equal(markupPrompt([]), MARKUP_PROMPT);
  assert.match(MARKUP_PROMPT, /\[\[DESIGN#heading\]\]/);
  const prompt = markupPrompt([
    { prefix: "P", files: ["PLAN.md"] },
    { prefix: "ADR", files: ["docs/adr.md", "old/adr.md"] },
  ]);
  assert.match(prompt, /P13 for item P13 in PLAN\.md; ADR13 for item ADR13 in docs\/adr\.md or old\/adr\.md/);
});
