import { test } from "node:test";
import assert from "node:assert/strict";
import type { SDKPartialAssistantMessage } from "@anthropic-ai/claude-agent-sdk";
import { finishedText, ReplyStream } from "../src/core/stream.ts";

test("a paragraph is finished at its blank line", () => {
  assert.equal(finishedText("First para"), "");
  assert.equal(finishedText("First para\nstill it\n"), "");
  assert.equal(finishedText("First para\n\nSecond"), "First para");
  assert.equal(finishedText("One\n\nTwo\n\nThr"), "One\n\nTwo");
});

test("a code fence waits for its closing fence, blank lines and all", () => {
  const open = "Look:\n\n```ts\nconst a = 1;\n\nconst b = 2;\n";
  assert.equal(finishedText(open), "Look:");
  assert.equal(finishedText(open + "```\n\nNext"), open + "```");
  // A shorter or different fence does not close it.
  assert.equal(finishedText("````\nx\n```\n\ny\n\n"), "");
  assert.equal(finishedText("~~~\nx\n```\n\n~~~\n\nz"), "~~~\nx\n```\n\n~~~");
});

test("a list waits until a line after a blank line is neither an item nor indented", () => {
  const list = "Steps:\n- one\n- two\n\n";
  assert.equal(finishedText(list), "");
  assert.equal(finishedText(list + "- three\n\n"), "");
  assert.equal(finishedText(list + "  more of two\n\n"), "");
  assert.equal(finishedText(list + "After the list\n"), "Steps:\n- one\n- two");
  assert.equal(finishedText("1. a\n\n2) b\n\nDone.\n"), "1. a\n\n2) b");
  // The closing sentence's first letter ends the list before its line does.
  assert.equal(finishedText(list + "T"), "Steps:\n- one\n- two");
  assert.equal(finishedText(list + "-"), "");
  assert.equal(finishedText(list + " "), "");
  assert.equal(finishedText(list + "3"), "");
});

test("a table ends at its blank line", () => {
  assert.equal(finishedText("| a | b |\n|---|---|\n| 1 | 2 |\n\nNext"), "| a | b |\n|---|---|\n| 1 | 2 |");
});

// Only the fields the stream reads.
const ev = (event: object) => ({ type: "stream_event", event, parent_tool_use_id: null }) as unknown as SDKPartialAssistantMessage;
const start = () => ev({ type: "message_start", message: {} });
const block = (index: number, type = "text") => ev({ type: "content_block_start", index, content_block: { type } });
const delta = (index: number, text: string) => ev({ type: "content_block_delta", index, delta: { type: "text_delta", text } });
const stop = (index: number) => ev({ type: "content_block_stop", index });

test("a text block shows each time it finishes a paragraph, under one id", () => {
  const s = new ReplyStream();
  s.event(start());
  s.event(block(0));
  assert.equal(s.event(delta(0, "One. ")), undefined);
  const first = s.event(delta(0, "Still one.\n\nTwo"));
  assert.equal(first?.text, "One. Still one.");
  assert.equal(s.event(delta(0, " goes on")), undefined);
  const second = s.event(delta(0, ".\n\nThree."));
  assert.equal(second?.text, "One. Still one.\n\nTwo goes on.");
  assert.equal(second?.id, first?.id);
  s.event(stop(0));
  // The complete message's text takes the id its paragraphs showed under.
  assert.equal(s.idFor("One. Still one.\n\nTwo goes on.\n\nThree."), first?.id);
});

test("blocks are told apart by index, and each id is handed out once", () => {
  const s = new ReplyStream();
  s.event(start());
  s.event(block(0));
  s.event(block(1, "tool_use"));
  s.event(block(2));
  const a = s.event(delta(0, "A1\n\nA2"))!;
  const b = s.event(delta(2, "B1\n\nB2"))!;
  assert.notEqual(a.id, b.id);
  assert.equal(s.event(delta(1, "ignored\n\n")), undefined);
  s.event(stop(0));
  s.event(stop(2));
  assert.equal(s.idFor("B1\n\nB2"), b.id);
  assert.equal(s.idFor("A1\n\nA2"), a.id);
  assert.notEqual(s.idFor("A1\n\nA2"), a.id);
});

test("a block that never showed a paragraph still matches by its text", () => {
  const s = new ReplyStream();
  s.event(start());
  s.event(block(0));
  assert.equal(s.event(delta(0, "Short.")), undefined);
  s.event(stop(0));
  const id = s.idFor("Short.");
  assert.ok(id);
  s.reset();
  assert.notEqual(s.idFor("Short."), id);
});
