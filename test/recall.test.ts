import { test } from "node:test";
import assert from "node:assert/strict";
import { sentTexts, step, type Recall } from "../src/core/recall.ts";
import type { Entry } from "../src/core/types.ts";

const entry = (kind: Entry["kind"], text: string): Entry => ({ id: text, kind, text });

test("the sent list holds messages and commands, oldest first, repeats in a row once", () => {
  const entries = [
    entry("user", "a"), entry("assistant", "reply"), entry("tool", "ls"),
    entry("command", "/dec"), entry("command", "/dec"), entry("user", "b"),
  ];
  assert.deepEqual(sentTexts(entries), ["a", "/dec", "b"]);
});

test("Up goes to older messages and stops at the oldest", () => {
  const sent = ["a", "b"];
  let recall: Recall = { at: null, draft: "" };
  const texts: string[] = [];
  for (;;) {
    const r = step(sent, recall, "up", "draft");
    if (!r) break;
    texts.push(r.text);
    recall = r.recall;
  }
  assert.deepEqual(texts, ["b", "a"]);
  assert.equal(recall.draft, "draft");
});

test("Down goes to newer messages, then gives back the draft", () => {
  const sent = ["a", "b"];
  const recall: Recall = { at: 0, draft: "half-typed" };
  const first = step(sent, recall, "down", "a")!;
  assert.equal(first.text, "b");
  const second = step(sent, first.recall, "down", "b")!;
  assert.equal(second.text, "half-typed");
  assert.equal(second.recall.at, null);
  assert.equal(step(sent, second.recall, "down", "half-typed"), undefined);
});

test("Up with nothing sent does nothing", () => {
  assert.equal(step([], { at: null, draft: "" }, "up", "x"), undefined);
});
