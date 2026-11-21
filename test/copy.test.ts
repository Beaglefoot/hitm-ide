import { test } from "node:test";
import assert from "node:assert/strict";
import { fenceCode, replyTurns, turnMarkdown } from "../src/core/copy.ts";
import type { Entry, EntryKind } from "../src/core/types.ts";

const e = (id: string, kind: EntryKind, text = id): Entry => ({ id, kind, text });

test("a turn's replies go together, keyed by the last, tool calls left out", () => {
  const turns = replyTurns([
    e("u1", "user"), e("a1", "assistant"), e("t1", "tool"), e("a2", "assistant"), e("t2", "tool"),
    e("u2", "user"), e("a3", "assistant"),
  ]);
  assert.deepEqual([...turns], [["a2", ["a1", "a2"]], ["a3", ["a3"]]]);
});

test("a command sent to Claude starts a turn; a turn with no text has no buttons", () => {
  const turns = replyTurns([
    e("a0", "assistant"), e("c1", "command"), e("t1", "tool"), e("u1", "user"), e("a1", "assistant"),
  ]);
  assert.deepEqual([...turns], [["a0", ["a0"]], ["a1", ["a1"]]]);
});

test("the turn's Markdown keeps references as typed, blocks a blank line apart", () => {
  assert.equal(turnMarkdown([e("a", "assistant", "See [[D3]].\n"), e("b", "assistant", "  "), e("c", "assistant", "Done.")]), "See [[D3]].\n\nDone.");
});

test("a fence's code is copied without its last newline", () => {
  assert.equal(fenceCode("npm test\n"), "npm test");
  assert.equal(fenceCode("a\n\n"), "a\n");
});
