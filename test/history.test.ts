import { test } from "node:test";
import assert from "node:assert/strict";
import { numberMessages, replaceEntry, type Saved } from "../src/core/history.ts";
import type { Entry } from "../src/core/types.ts";

const entry = (kind: Entry["kind"], n?: number): Entry => ({ id: `${kind}${n ?? ""}`, kind, text: "x", n });
const numbers = (s: Saved) => s.entries.map((e) => `${e.kind}:${e.n ?? "-"}`).join(" ");

test("history without numbers gets the user's messages numbered", () => {
  const s: Saved = { sessionId: "s", started: true, entries: [entry("user"), entry("tool"), entry("assistant"), entry("user")] };
  numberMessages(s);
  assert.equal(numbers(s), "user:1 tool:- assistant:- user:2");
  assert.equal(s.next, 3);
});

test("history from when replies were numbered is renumbered from M1", () => {
  const s: Saved = { sessionId: "s", started: true, next: 5, entries: [entry("user", 1), entry("assistant", 2), entry("user", 3), entry("assistant", 4)] };
  numberMessages(s);
  assert.equal(numbers(s), "user:1 assistant:- user:2 assistant:-");
  assert.equal(s.next, 3);
});

test("numbered history is left as it is", () => {
  const s: Saved = { sessionId: "s", started: true, next: 3, entries: [entry("user", 1), entry("assistant"), entry("user", 2)] };
  numberMessages(s);
  assert.equal(numbers(s), "user:1 assistant:- user:2");
  assert.equal(s.next, 3);
});

test("an entry that comes again takes its old place; a new one does not", () => {
  const entries: Entry[] = [entry("user", 1), { id: "r", kind: "assistant", text: "One." }, entry("tool")];
  assert.equal(replaceEntry(entries, { id: "r", kind: "assistant", text: "One.\n\nTwo." }), true);
  assert.deepEqual(entries.map((e) => e.text), ["x", "One.\n\nTwo.", "x"]);
  assert.equal(replaceEntry(entries, { id: "new", kind: "assistant", text: "y" }), false);
  assert.equal(entries.length, 3);
});
