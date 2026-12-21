import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addArchived, ago, messageGists, messageKey, mustFork, numberEntry, numberMessages, parseMessageKey, replaceEntry, sessionTitle, STILL_OPEN_MS, type Saved,
} from "../src/core/history.ts";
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

test("each side discussion numbers its own messages from 1, apart from the main conversation's", () => {
  const side = { id: 1, anchorId: "a", quote: "q", mode: "fork" as const, status: "open" as const, sessionId: "x", started: true, entries: [entry("user"), entry("assistant"), entry("user")] };
  const s: Saved = { sessionId: "s", started: true, entries: [entry("user"), entry("user"), entry("user")], sides: [side] };
  numberMessages(s);
  assert.equal(numbers(s), "user:1 user:2 user:3");
  assert.equal(side.entries.map((e) => e.n ?? "-").join(" "), "1 - 2");
  const next: Entry = { id: "n", kind: "user", text: "y" };
  numberEntry(side, next);
  assert.equal(next.n, 3);
  const reply: Entry = { id: "r", kind: "assistant", text: "z" };
  numberEntry(side, reply);
  assert.equal(reply.n, undefined);
});

test("a message's key names its side discussion, and reads back", () => {
  assert.equal(messageKey(7), "M7");
  assert.equal(messageKey(3, 1), "S1.M3");
  assert.deepEqual(parseMessageKey("M7"), { n: 7 });
  assert.deepEqual(parseMessageKey("S1.M3"), { n: 3, side: 1 });
  assert.equal(parseMessageKey("S1"), undefined);
  assert.equal(parseMessageKey("D3"), undefined);
});

test("a message's gist is its text with the start of its first answer", () => {
  const entries: Entry[] = [
    { id: "u1", kind: "user", n: 1, text: "First?" },
    { id: "t", kind: "tool", text: "Read" },
    { id: "a1", kind: "assistant", text: "One." },
    { id: "a2", kind: "assistant", text: "Two." },
    { id: "u2", kind: "user", n: 2, text: "x".repeat(10) },
    { id: "c", kind: "command", text: "/dec" },
  ];
  assert.deepEqual(messageGists(entries, 5), [{ n: 1, text: "First?".slice(0, 4) + "…", answer: "One." }, { n: 2, text: "xxxx…" }]);
});

test("an entry that comes again takes its old place; a new one does not", () => {
  const entries: Entry[] = [entry("user", 1), { id: "r", kind: "assistant", text: "One." }, entry("tool")];
  assert.equal(replaceEntry(entries, { id: "r", kind: "assistant", text: "One.\n\nTwo." }), true);
  assert.deepEqual(entries.map((e) => e.text), ["x", "One.\n\nTwo.", "x"]);
  assert.equal(replaceEntry(entries, { id: "new", kind: "assistant", text: "y" }), false);
  assert.equal(entries.length, 3);
});

test("the archive keeps a conversation once, newest first, and drops the oldest beyond the cap", () => {
  const a = (id: string) => ({ sessionId: id, at: 0, sides: [] });
  const first = addArchived([a("b"), a("c")], a("a"), 3);
  assert.deepEqual(first.index.map((x) => x.sessionId), ["a", "b", "c"]);
  assert.deepEqual(first.dropped, []);
  const again = addArchived(first.index, a("c"), 3);
  assert.deepEqual(again.index.map((x) => x.sessionId), ["c", "a", "b"]);
  const over = addArchived(again.index, a("d"), 3);
  assert.deepEqual(over.dropped, ["b"]);
});

test("Continue forks only a transcript something else wrote in the last few minutes", () => {
  const now = 10 * 60_000;
  assert.equal(mustFork(now - 60_000, now), true, "changed a minute ago, not the panel's");
  assert.equal(mustFork(now - STILL_OPEN_MS - 1, now), false, "quiet for longer");
  assert.equal(mustFork(now - 60_000, now, now - 61_000), false, "the panel put it away as it last changed");
  assert.equal(mustFork(now - 60_000, now, now - 120_000), true, "written after the panel put it away");
});

test("times read as how long ago", () => {
  const now = 100 * 86_400_000;
  assert.equal(ago(now - 10_000, now), "just now");
  assert.equal(ago(now - 60_000, now), "1 minute ago");
  assert.equal(ago(now - 3 * 3_600_000, now), "3 hours ago");
  assert.equal(ago(now - 2 * 86_400_000, now), "2 days ago");
});

test("a session's title loses the panel's message number", () => {
  assert.equal(sessionTitle("[M1] Take a look at P14"), "Take a look at P14");
  assert.equal(sessionTitle("P14"), "P14");
  assert.equal(sessionTitle(""), "(no title)");
});
