import { test } from "node:test";
import assert from "node:assert/strict";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { thinkingAfter } from "../src/core/session.ts";

// Only the fields thinkingAfter reads; the rest of each SDK message does not matter here.
const msg = (m: object) => m as SDKMessage;
const assistant = (blocks: object[], parent: string | null = null) =>
  msg({ type: "assistant", parent_tool_use_id: parent, message: { content: blocks } });
const toolResult = (parent: string | null = null) =>
  msg({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result" }] } });

test("a tool call stops thinking until its result comes back", () => {
  const call = assistant([{ type: "tool_use", id: "t", name: "Bash", input: {} }]);
  assert.equal(thinkingAfter(call, true), false);
  assert.equal(thinkingAfter(toolResult(), false), true);
});

test("after text or a thinking block Claude goes on", () => {
  assert.equal(thinkingAfter(assistant([{ type: "text", text: "Done." }]), true), true);
  assert.equal(thinkingAfter(assistant([{ type: "thinking", thinking: "" }]), true), true);
});

test("a subagent's messages leave the main conversation's state alone", () => {
  assert.equal(thinkingAfter(assistant([{ type: "text", text: "Found it." }], "task"), false), false);
  assert.equal(thinkingAfter(toolResult("task"), false), false);
});

test("the result ends thinking; other messages keep it", () => {
  assert.equal(thinkingAfter(msg({ type: "result", subtype: "success" }), true), false);
  assert.equal(thinkingAfter(msg({ type: "system", subtype: "thinking_tokens", estimated_tokens: 900 }), false), false);
  assert.equal(thinkingAfter(msg({ type: "tool_progress" }), true), true);
});
