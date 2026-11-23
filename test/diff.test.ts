import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { diffCounts, diffHtml, fileLanguage, inputDiff, lineDiff, patchDiff } from "../src/core/diff.ts";
import { describeCall, findToolCall, rowCounts, withResult } from "../src/core/toolCall.ts";
import { transcriptEntries, type TranscriptMessage } from "../src/core/transcript.ts";
import { withEditResults } from "../src/toolCalls.ts";

const editResult = {
  filePath: "/p/src/a.ts",
  oldString: "b",
  newString: "B",
  structuredPatch: [
    { oldStart: 3, oldLines: 3, newStart: 3, newLines: 4, lines: [" a", "-b", "+B", "+C", " d"] },
    { oldStart: 40, oldLines: 2, newStart: 41, newLines: 1, lines: [" x", "-y"] },
  ],
};

test("an edit's diff is Claude Code's patch once it has one, with its line counts", () => {
  const call = describeCall("Edit", { file_path: "/p/src/a.ts", old_string: "b", new_string: "B\nC" });
  assert.equal(call.edit?.computed, true);
  assert.equal(call.input, undefined);
  assert.deepEqual(rowCounts(call), {}, "no counts before the result");
  const done = withResult(call, "The file has been updated.", false, editResult);
  assert.deepEqual(done.edit, { file: "/p/src/a.ts", hunks: [
    { oldStart: 3, newStart: 3, lines: [" a", "-b", "+B", "+C", " d"] },
    { oldStart: 40, newStart: 41, lines: [" x", "-y"] },
  ] });
  assert.deepEqual(rowCounts(done), { added: 2, removed: 2 });
});

test("a failed edit keeps the diff worked out from its input, and has no counts", () => {
  const call = describeCall("Edit", { file_path: "a.ts", old_string: "x\ny\nz", new_string: "x\nY\nz" });
  const failed = withResult(call, "String not found", true);
  assert.deepEqual(failed.edit?.hunks[0].lines, [" x", "-y", "+Y", " z"]);
  assert.equal(failed.failed, true);
  assert.deepEqual(rowCounts(failed), {});
});

test("a write that made a file shows its content; one over a file shows the patch", () => {
  const created = patchDiff("Write", "n.md", { type: "create", filePath: "n.md", content: "one\ntwo\n", structuredPatch: [] });
  assert.deepEqual(created, { file: "n.md", created: true, content: "one\ntwo\n", hunks: [] });
  assert.deepEqual(diffCounts(created!), { added: 2, removed: 0 });
  const updated = patchDiff("Write", "n.md", { type: "update", content: "one\n", structuredPatch: [{ oldStart: 1, newStart: 1, lines: [" one", "-two"] }] });
  assert.deepEqual(diffCounts(updated!), { added: 0, removed: 1 });
  assert.deepEqual(inputDiff("Write", { file_path: "n.md", content: "x" }), { file: "n.md", content: "x", hunks: [], computed: true });
});

test("a line diff keeps the common lines and puts removals before additions", () => {
  assert.deepEqual(lineDiff(["a", "b", "c", "d"], ["a", "B", "c", "D", "e"]), [" a", "-b", "+B", " c", "-d", "+D", "+e"]);
  assert.deepEqual(lineDiff([], ["a"]), ["+a"]);
  assert.deepEqual(lineDiff(["a"], ["a"]), [" a"]);
});

test("diff lines are numbered as Claude Code numbers them, coloured a side at a time", () => {
  const diff = patchDiff("Edit", "a.ts", editResult)!;
  const sides: string[] = [];
  const { html, plain } = diffHtml(diff, (code) => (sides.push(code), code.split("\n").map((l) => `<i>${l}</i>`).join("\n") + "\n"));
  assert.equal(plain, false);
  assert.deepEqual(sides.slice(0, 2), ["a\nb\nd", "a\nB\nC\nd"]);
  const rows = html.split("</span><span class=\"dl").length;
  assert.equal(rows, 8, "five lines, a gap, two lines");
  assert.match(html, /<span class="dl del"><span class="ln"> 4<\/span><span class="sign">-<\/span><i>b<\/i>/);
  assert.match(html, /<span class="dl add"><span class="ln"> 5<\/span><span class="sign">\+<\/span><i>C<\/i>/);
  assert.match(html, /<span class="dl del"><span class="ln">41<\/span><span class="sign">-<\/span><i>y<\/i>/);
  assert.match(html, /class="dl gap"/);
});

test("a diff worked out from the input has no line numbers, and says when it was left plain", () => {
  const { html, plain } = diffHtml(inputDiff("Edit", { file_path: "a.ts", old_string: "<a>", new_string: "<b>" })!, () => "");
  assert.equal(plain, true);
  assert.doesNotMatch(html, /class="ln"/);
  assert.match(html, /&#60;a&#62;/);
});

test("a file is coloured by its extension, or by its name", () => {
  assert.equal(fileLanguage("/p/src/a.test.ts"), "ts");
  assert.equal(fileLanguage("/p/Makefile"), "makefile");
  assert.equal(fileLanguage("/p/.env"), ".env");
});

const assistant = (id: string, name: string, input: Record<string, unknown>): TranscriptMessage => ({
  type: "assistant", uuid: `a-${id}`, parent_tool_use_id: null, message: { content: [{ type: "tool_use", id, name, input }] },
});
const user = (id: string, extra: Partial<TranscriptMessage> = {}): TranscriptMessage => ({
  type: "user", uuid: `r-${id}`, parent_tool_use_id: null, message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] }, ...extra,
});

test("a transcript's edit rows get their line counts from Claude Code's results", () => {
  const messages = [
    assistant("t1", "Edit", { file_path: "/p/src/a.ts", old_string: "b", new_string: "B\nC" }),
    user("t1", { tool_use_result: editResult }),
    assistant("t2", "Edit", { file_path: "/p/src/a.ts", old_string: "q", new_string: "Q" }),
    user("t2"),
  ];
  const [one, two] = transcriptEntries(messages).entries;
  assert.equal(one.added, 2);
  assert.equal(one.removed, 2);
  assert.equal(two.added, undefined, "no result kept: no counts");
  assert.deepEqual(findToolCall(messages, "t1")?.edit?.hunks[1].oldStart, 40);
});

test("the results the SDK leaves out are read from the transcript file", async () => {
  const config = await mkdtemp(join(tmpdir(), "hitm-"));
  const dir = join(config, "projects", "-p-q");
  await mkdir(dir, { recursive: true });
  const lines = [
    JSON.stringify({ type: "user", uuid: "r-t1", toolUseResult: editResult }),
    JSON.stringify({ type: "user", uuid: "r-t2", toolUseResult: { stdout: "x" } }),
    '{"uuid": "cut short", "structuredPatch"',
  ];
  await writeFile(join(dir, "s1.jsonl"), lines.join("\n"));
  const before = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = config;
  try {
    const [r1, r2] = await withEditResults([user("t1"), user("t2")], "s1", "/p/q");
    assert.deepEqual(r1.tool_use_result, editResult);
    assert.equal(r2.tool_use_result, undefined);
    // Another folder's session is found by its id.
    const [found] = await withEditResults([user("t1")], "s1", "/elsewhere");
    assert.deepEqual(found.tool_use_result, editResult);
  } finally {
    if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = before;
  }
});
