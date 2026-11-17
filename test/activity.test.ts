import { test } from "node:test";
import assert from "node:assert/strict";
import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { Activities, thinkingAfter } from "../src/core/activity.ts";

// Only the fields the tracker reads; the rest of each SDK message does not matter here.
const msg = (m: object) => m as SDKMessage;
const assistant = (blocks: object[], parent: string | null = null) =>
  msg({ type: "assistant", parent_tool_use_id: parent, message: { content: blocks } });
const call = (id: string, name: string, input: object) => assistant([{ type: "tool_use", id, name, input }]);
const toolResult = (id = "t", parent: string | null = null) =>
  msg({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id }] } });
const tasks = (...list: object[]) => msg({ type: "system", subtype: "background_tasks_changed", tasks: list });
const summary = (a: Activities) => a.list().map((x) => `${x.kind}${x.text ? ` ${x.text}` : ""}${x.background ? " (bg)" : ""}`);

test("a tool call stops thinking until its result comes back", () => {
  assert.equal(thinkingAfter(call("t", "Bash", {}), true), false);
  assert.equal(thinkingAfter(toolResult(), false), true);
});

test("after text or a thinking block Claude goes on", () => {
  assert.equal(thinkingAfter(assistant([{ type: "text", text: "Done." }]), true), true);
  assert.equal(thinkingAfter(assistant([{ type: "thinking", thinking: "" }]), true), true);
});

test("a subagent's messages leave the main conversation's state alone", () => {
  assert.equal(thinkingAfter(assistant([{ type: "text", text: "Found it." }], "task"), false), false);
  assert.equal(thinkingAfter(toolResult("t", "task"), false), false);
});

test("the result ends thinking; other messages keep it", () => {
  assert.equal(thinkingAfter(msg({ type: "result", subtype: "success" }), true), false);
  assert.equal(thinkingAfter(msg({ type: "system", subtype: "thinking_tokens", estimated_tokens: 900 }), false), false);
  assert.equal(thinkingAfter(msg({ type: "tool_progress" }), true), true);
});

test("a turn: thinking, then a shell command, then thinking, then nothing", () => {
  const a = new Activities();
  assert.equal(a.start(1000), true);
  assert.deepEqual(summary(a), ["thinking"]);
  assert.equal(a.apply(call("t", "Bash", { command: "npm test\n--watch" }), 2000), true);
  assert.deepEqual(summary(a), ["shell npm test"]);
  assert.equal(a.list()[0].since, 2000);
  assert.equal(a.apply(toolResult("t"), 3000), true);
  assert.deepEqual(summary(a), ["thinking"]);
  assert.equal(a.list()[0].since, 3000);
  assert.equal(a.apply(msg({ type: "result", subtype: "success" })), true);
  assert.deepEqual(summary(a), []);
});

test("an interrupted turn leaves no tool call waiting", () => {
  const a = new Activities();
  a.start();
  a.apply(call("t", "Read", { file_path: "README.md" }));
  a.apply(msg({ type: "result", subtype: "error_during_execution" }));
  assert.deepEqual(summary(a), []);
});

test("background tasks outlive the turn, keep their start time, and skip housekeeping", () => {
  const a = new Activities();
  a.apply(tasks({ task_id: "b1", task_type: "local_bash", description: "tail -f log" }), 1000);
  a.apply(msg({ type: "result", subtype: "success" }));
  assert.deepEqual(summary(a), ["shell tail -f log (bg)"]);
  const changed = a.apply(
    tasks(
      { task_id: "b1", task_type: "local_bash", description: "tail -f log" },
      { task_id: "m1", task_type: "monitor_ws", description: "watch CI" },
      { task_id: "w1", task_type: "local_agent", description: "watcher", ambient: true },
    ),
    5000,
  );
  assert.equal(changed, true);
  assert.deepEqual(summary(a), ["shell tail -f log (bg)", "monitor watch CI (bg)"]);
  assert.equal(a.list()[0].since, 1000);
  a.apply(tasks());
  assert.deepEqual(summary(a), []);
});

test("messages that change nothing report no change", () => {
  const a = new Activities();
  a.start();
  assert.equal(a.start(), false);
  assert.equal(a.apply(msg({ type: "tool_progress" })), false);
  assert.equal(a.clear(), true);
  assert.equal(a.clear(), false);
});
