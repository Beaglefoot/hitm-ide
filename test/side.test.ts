import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentText, digest, firstMessage, formatTokens, pointDecAt, sideInfo, sidePrompt, transcript, type Side } from "../src/core/side.ts";
import type { Entry } from "../src/core/types.ts";

const main: Entry[] = [
  { id: "u1", kind: "user", n: 1, text: "How do hover cards work?" },
  { id: "t1", kind: "tool", tool: "Read", text: "src/core/markup.ts" },
  { id: "a1", kind: "assistant", text: "The panel looks up each reference in the index." },
  { id: "u2", kind: "user", n: 2, text: "And diagrams?" },
  { id: "a2", kind: "assistant", text: "Mermaid fences are drawn at natural size." },
];

const side: Side = {
  id: 1, anchorId: "a2", quote: "drawn at natural size", mode: "handoff", status: "open",
  sessionId: "s", started: false,
  entries: [
    { id: "q", kind: "user", text: "Why natural size?" },
    { id: "r", kind: "assistant", text: "Shrinking makes text unreadable." },
  ],
};

test("a digest lists the user's messages with their answers, then the source reply", () => {
  const d = digest(main, "a2");
  assert.match(d, /- M1: How do hover cards work\?\n {2}Answer: The panel looks up/);
  assert.match(d, /- M2: And diagrams\?\n {2}Answer: Mermaid fences/);
  assert.match(d, /The reply the passage was selected in:\n\nMermaid fences are drawn at natural size\.$/);
});

test("the first side message quotes the passage before the question", () => {
  assert.equal(
    firstMessage(side, "Why?"),
    "[Side discussion S1] The user selected this passage to discuss:\n\n> drawn at natural size\n\nWhy?",
  );
  assert.match(firstMessage(side, "Why?", "CONTEXT"), /^CONTEXT\n\n---\n\[Side discussion S1\]/);
});

test("transcripts and attachments read as plain text", () => {
  assert.equal(transcript(side.entries), "User: Why natural size?\n\nClaude: Shrinking makes text unreadable.");
  const numbered = side.entries.map((e) => (e.kind === "user" ? { ...e, n: 1 } : e));
  assert.equal(transcript(numbered, 1), "[S1.M1] User: Why natural size?\n\nClaude: Shrinking makes text unreadable.");
  const text = attachmentText({ sideId: 1, kind: "summary", text: "Keep it." }, side);
  assert.equal(text, "[Summary of side discussion S1 about «drawn at natural size»]\nKeep it.");
});

test("side info counts messages and carries entries only once merged", () => {
  assert.equal(sideInfo(side).messages, 2);
  assert.deepEqual(sideInfo({ ...side, entries: [{ ...side.entries[0], n: 1 }, side.entries[1]] }).said, [
    { n: 1, text: "Why natural size?", answer: "Shrinking makes text unreadable." },
  ]);
  assert.equal(sideInfo(side).entries, undefined);
  assert.equal(sideInfo({ ...side, status: "merged" }).entries?.length, 2);
});

test("the side prompt tells Claude how the side discussion's messages are numbered", () => {
  const prompt = sidePrompt(side, "MAIN");
  assert.match(prompt, /the\s+first is S1\.M1, and each one after it comes as `\[S1\.M2\] text`/);
  assert.match(prompt, /\[\[S1\.M2\]\], and a message of the main discussion as \[\[M7\]\]/);
});

test("dec calls in a side session are pointed at the main ledger", () => {
  assert.equal(pointDecAt("dec add 'Keep it' -r yes", "M"), "dec -s M add 'Keep it' -r yes");
  assert.equal(pointDecAt("dec", "M"), "dec -s M");
  assert.equal(pointDecAt("dec 3 agreed && dec", "M"), "dec -s M 3 agreed && dec -s M");
  assert.equal(pointDecAt("dec -s other add x", "M"), "dec -s other add x");
  assert.equal(pointDecAt("git log; echo decide; decode x", "M"), "git log; echo decide; decode x");
});

test("token counts are rounded for display", () => {
  assert.equal(formatTokens(3), "~10");
  assert.equal(formatTokens(412), "~410");
  assert.equal(formatTokens(1234), "~1.2k");
  assert.equal(formatTokens(18_400), "~18k");
  assert.equal(formatTokens(140_000), "~140k");
});
