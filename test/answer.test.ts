import { test } from "node:test";
import assert from "node:assert/strict";
import { answerCommand } from "../src/core/answer.ts";
import { parseCommand } from "../src/core/commands.ts";

test("an answer from a card becomes the /dec line the panel runs", () => {
  const line = answerCommand(3, "  keep the cache\nfor now ");
  assert.equal(line, "/dec 3 keep the cache for now");
  assert.deepEqual(parseCommand(line!), { tool: "dec", args: "3 keep the cache for now" });
});

test("an empty answer records nothing", () => {
  assert.equal(answerCommand(3, " \n "), undefined);
});
