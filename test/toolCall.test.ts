import { test } from "node:test";
import assert from "node:assert/strict";
import { describeCall, findToolCall, inputText, withResult } from "../src/core/toolCall.ts";
import { transcriptEntries, type TranscriptMessage } from "../src/core/transcript.ts";

const msg = (type: string, uuid: string, content: unknown): TranscriptMessage => ({
  type,
  uuid,
  message: { role: type, content },
  parent_tool_use_id: null,
});
const bash = (id: string, input: Record<string, unknown>) => msg("assistant", `a-${id}`, [{ type: "tool_use", id, name: "Bash", input }]);
const result = (id: string, content: unknown, is_error?: boolean) =>
  msg("user", `r-${id}`, [{ type: "tool_result", tool_use_id: id, content, ...(is_error ? { is_error } : {}) }]);

test("a Bash call comes back with its whole command, its description and its output", () => {
  const command = "npm run typecheck \\\n  && npm test";
  const found = findToolCall([bash("t1", { command, description: "Run the checks" }), result("t1", "\x1b[32mok\x1b[0m 12 tests\n")], "t1");
  assert.deepEqual(found, { tool: "Bash", command, description: "Run the checks", output: "ok 12 tests\n" });
});

test("a failed call is marked, and so is its row in a transcript", () => {
  const messages = [bash("t1", { command: "false" }), result("t1", "Exit code 1", true)];
  assert.equal(findToolCall(messages, "t1")?.failed, true);
  assert.equal(transcriptEntries(messages).entries[0].failed, true);
});

test("a call with no result yet is running; one the transcript lacks is not found", () => {
  const messages = [bash("t1", { command: "sleep 60", run_in_background: true })];
  assert.deepEqual(findToolCall(messages, "t1"), { tool: "Bash", command: "sleep 60", background: true, running: true });
  assert.equal(findToolCall(messages, "t2"), undefined);
});

test("another tool shows its input as plain text, values of several lines indented", () => {
  assert.equal(
    inputText({ file_path: "src/a.ts", old_string: "a\nb", replace_all: false }),
    "file_path: src/a.ts\nold_string:\n  a\n  b\nreplace_all: false",
  );
  const call = describeCall("Grep", { pattern: "TODO" });
  assert.deepEqual(withResult(call, [{ type: "text", text: "src/a.ts:3" }, { type: "image" }]), {
    tool: "Grep",
    input: "pattern: TODO",
    output: "src/a.ts:3\n[image]",
  });
});
