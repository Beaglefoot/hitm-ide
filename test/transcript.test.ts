import { test } from "node:test";
import assert from "node:assert/strict";
import { forkPointAfter, settledAt, transcriptEntries, type TranscriptMessage } from "../src/core/transcript.ts";

const user = (uuid: string, content: unknown, extra: Partial<TranscriptMessage> = {}): TranscriptMessage => ({
  type: "user",
  uuid,
  message: { role: "user", content },
  parent_tool_use_id: null,
  ...extra,
});
const assistant = (uuid: string, content: unknown[], extra: Partial<TranscriptMessage> = {}): TranscriptMessage => ({
  type: "assistant",
  uuid,
  message: { role: "assistant", content },
  parent_tool_use_id: null,
  ...extra,
});
const shown = (m: TranscriptMessage[]) => transcriptEntries(m).entries.map((e) => `${e.kind}${e.n ? `:M${e.n}` : ""} ${e.text}`);

test("a CLI session shows the user's messages numbered, replies and a line per tool call", () => {
  const t = transcriptEntries([
    user("u1", "Take a look at P14"),
    assistant("a1", [{ type: "thinking", thinking: "hm" }]),
    assistant("a2", [{ type: "tool_use", id: "t1", name: "Bash", input: { command: "grep -n P14 PLAN.md" } }]),
    user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "27: P14" }]),
    assistant("a3", [{ type: "text", text: "P14 is in PLAN.md." }]),
    user("u2", "Go ahead"),
  ]);
  assert.deepEqual(
    t.entries.map((e) => `${e.kind}${e.n ? `:M${e.n}` : ""} ${e.text}`),
    ["user:M1 Take a look at P14", "tool grep -n P14 PLAN.md", "assistant P14 is in PLAN.md.", "user:M2 Go ahead"],
  );
  assert.equal(t.next, 3);
  assert.equal(t.entries[0].id, "u1");
});

test("a message that shows as nothing lands on the entry before it", () => {
  const t = transcriptEntries([
    user("u1", "Hi"),
    assistant("a1", [{ type: "thinking", thinking: "hm" }]),
    assistant("a2", [{ type: "tool_use", id: "t1", name: "Read", input: { file_path: "a.ts" } }]),
    user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "…" }]),
  ]);
  assert.equal(t.anchors.get("u1"), "u1");
  assert.equal(t.anchors.get("a1"), "u1");
  assert.equal(t.anchors.get("r1"), "t1");
});

test("the panel's [M7] prefix gives the number and is not shown", () => {
  const t = transcriptEntries([user("u1", "[M3] Third"), user("u2", "plain")]);
  assert.deepEqual(t.entries.map((e) => [e.n, e.text]), [[3, "Third"], [4, "plain"]]);
  assert.equal(t.next, 5);
});

test("a side discussion's [S1.M2] prefix is not shown", () => {
  const t = transcriptEntries([user("u1", "[M3] Third"), user("u2", "[S1.M2] Why?")]);
  assert.deepEqual(t.entries.map((e) => [e.n, e.text]), [[3, "Third"], [4, "Why?"]]);
});

test("subagents, meta messages and reminders stay out", () => {
  assert.deepEqual(
    shown([
      assistant("s1", [{ type: "text", text: "subagent says" }], { parent_tool_use_id: "t9" }),
      user("m1", "caveat", { isMeta: true }),
      user("u1", "Do it<system-reminder>be careful</system-reminder>"),
      user("u2", "<system-reminder>only this</system-reminder>"),
    ]),
    ["user:M1 Do it"],
  );
});

test("slash commands and shell commands show as commands with what they printed", () => {
  assert.deepEqual(
    shown([
      user("c1", "<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>"),
      user("c2", "<command-message>dec</command-message>\n<command-name>/dec</command-name>\n<command-args>3 yes</command-args>"),
      user("o2", "<local-command-stdout>#3 decided</local-command-stdout>"),
      user("b1", "<bash-input>ls</bash-input>"),
      user("b2", "<bash-stdout>a.ts</bash-stdout><bash-stderr></bash-stderr>"),
    ]),
    ["command /clear", "command /dec 3 yes", "command ! ls"],
  );
  const t = transcriptEntries([
    user("c2", "<command-name>/dec</command-name><command-args>3 yes</command-args>"),
    user("o2", "<local-command-stdout>#3 decided</local-command-stdout>"),
  ]);
  assert.equal(t.entries[0].output, "#3 decided");
});

test("compaction, background tasks and interruptions show as status rows", () => {
  assert.deepEqual(
    shown([
      user("k1", "This session is being continued…", { isCompactSummary: true }),
      user("n1", "<task-notification>\n<summary>Background command \"wait\" completed</summary>\n</task-notification>", { origin: { kind: "task-notification" } }),
      user("i1", [{ type: "text", text: "[Request interrupted by user]" }]),
    ]),
    [
      "status The conversation was compacted here: Claude went on from a summary of what came before.",
      'status Background command "wait" completed',
      "status Stopped by the user.",
    ],
  );
});

test("a reply with two text blocks gets two entries with distinct ids", () => {
  const t = transcriptEntries([assistant("a1", [{ type: "text", text: "One" }, { type: "text", text: "Two" }])]);
  assert.deepEqual(t.entries.map((e) => e.id), ["a1", "a1:1"]);
});

test("images in a message show as a placeholder", () => {
  assert.deepEqual(shown([user("u1", [{ type: "text", text: "See this" }, { type: "image", source: {} }])]), ["user:M1 See this\n\n[image]"]);
});

test("a CLI session's messages are marked as written without the markup instructions; a panel one's are not", () => {
  const cli = transcriptEntries([user("u1", "Hi"), assistant("a1", [{ type: "text", text: "dec 1" }, { type: "tool_use", id: "t", name: "Bash", input: {} }])]);
  assert.deepEqual(cli.entries.map((e) => e.unmarked), [true, true, undefined]);
  const panel = transcriptEntries([user("u1", "[M1] Hi"), assistant("a1", [{ type: "text", text: "[[D1]]" }])]);
  assert.deepEqual(panel.entries.map((e) => e.unmarked), [undefined, undefined]);
});

test("an old ADR's decision is found where Claude settled it: the user's message before dec N (P41)", () => {
  const bash = (uuid: string, id: string, command: string) => assistant(uuid, [{ type: "tool_use", id, name: "Bash", input: { command } }]);
  const messages = [
    user("u1", "Where should the cards go?"),
    bash("a1", "t1", 'dec add "Where cards go" -r "the panel"'),
    user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "#7 added" }]),
    user("u2", "agree"),
    bash("a2", "t2", 'cd /p && dec 7 "the panel"'),
    user("r2", [{ type: "tool_result", tool_use_id: "t2", content: "#7 decided" }]),
    user("u2b", "Promote it"),
    bash("a3", "t3", "dec promote 7 -t 'Cards go in the panel' <<'EOF'\nas typed: `/dec 7 agree`\ndec 7 again\nEOF\necho `dec 7 x`; dec 17 later"),
    user("u3", "<command-name>/dec</command-name><command-args>8 no</command-args>"),
  ];
  // Not where a later command quotes `/dec 7` in its text, or names dec 7 elsewhere on its line.
  assert.equal(settledAt(messages, 7), "u2");
  // The user's own /dec N is where it was settled.
  assert.equal(settledAt(messages, 8), "u3");
  // Added already settled, or never settled: not found.
  assert.equal(settledAt(messages, 9), undefined);
  assert.equal(settledAt(messages, 1), undefined);
});

test("Discuss in a session open read-only forks it at the end of the passage's turn (P42)", () => {
  const messages = [
    user("u1", "Take a look at P14"),
    assistant("a1", [{ type: "text", text: "Looking." }, { type: "tool_use", id: "t1", name: "Read", input: { file_path: "PLAN.md" } }]),
    user("r1", [{ type: "tool_result", tool_use_id: "t1", content: "P14" }]),
    assistant("s1", [{ type: "text", text: "a subagent" }], { parent_tool_use_id: "t9" }),
    assistant("a2", [{ type: "text", text: "P14 is in PLAN.md." }]),
    user("u2", "Go ahead"),
    assistant("a3", [{ type: "text", text: "Done." }]),
  ];
  const { entries } = transcriptEntries(messages);
  // A passage in "Looking." forks after the turn's last message of the session's own, not mid-turn.
  assert.equal(forkPointAfter(entries, "a1", messages), "a2");
  assert.equal(forkPointAfter(entries, "u1", messages), "a2");
  // In the last turn, the whole session.
  assert.equal(forkPointAfter(entries, "a3", messages), undefined);
  // History the panel kept whose ids the transcript does not have: the whole session.
  assert.equal(forkPointAfter([{ id: "x", kind: "assistant", text: "" }, { id: "y", kind: "user", text: "" }], "x", messages), undefined);
});
