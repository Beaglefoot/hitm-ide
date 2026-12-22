import { test } from "node:test";
import assert from "node:assert/strict";
import { commandNote, expandSkill, isNewConversation, isResume, needsClaude, parseCommand, terminalOnly, typedCommand } from "../src/core/commands.ts";

test("/dec and /terms are recognized, with or without arguments", () => {
  assert.deepEqual(parseCommand("/dec"), { tool: "dec", args: "" });
  assert.deepEqual(parseCommand(" /dec 15 agree \n"), { tool: "dec", args: "15 agree" });
  assert.deepEqual(parseCommand("/terms:terms n"), { tool: "terms", args: "n" });
  assert.deepEqual(parseCommand("/hitm:dec 3 agree"), { tool: "dec", args: "3 agree" });
  assert.equal(parseCommand("/hitm:hitm"), undefined);
  assert.equal(parseCommand("/decide"), undefined);
  assert.equal(parseCommand("/brief"), undefined);
  assert.equal(parseCommand("see /dec"), undefined);
});

test("only sync and scan go to Claude", () => {
  assert.equal(needsClaude({ tool: "dec", args: "sync" }), true);
  assert.equal(needsClaude({ tool: "terms", args: "scan docs/" }), true);
  assert.equal(needsClaude({ tool: "dec", args: "scan" }), false);
  assert.equal(needsClaude({ tool: "dec", args: "15 agree" }), false);
  // The card's Keep for the project: Claude writes the ADR. With a title the tool writes it.
  assert.equal(needsClaude({ tool: "dec", args: "promote 3" }), true);
  assert.equal(needsClaude({ tool: "dec", args: "promote 3 -t Cards go in the panel" }), false);
  assert.equal(needsClaude({ tool: "terms", args: "promote 3" }), false);
});

test("a skill expands with the output in place of its shell step", () => {
  const skill = "---\nname: dec\n---\n\n# dec\n\nRan with `$ARGUMENTS`:\n\n```!\ndec --stdin <<'X'\n$ARGUMENTS\nX\n```\n\nThen sync.\n";
  assert.equal(expandSkill(skill, { tool: "dec", args: "sync" }, "#1 open"), "# dec\n\nRan with `sync`:\n\n```text\n#1 open\n```\n\nThen sync.");
});

test("Claude hears about a command it did not see", () => {
  assert.equal(commandNote({ tool: "dec", args: "3 yes" }, "#3 decided: yes"), "(In the panel, the user ran `/dec 3 yes`. Output:)\n```text\n#3 decided: yes\n```");
});

test("/clear, /reset and /new start a new conversation; with arguments or other names they do not", () => {
  for (const t of ["/clear", " /clear \n", "/reset", "/new"]) assert.equal(isNewConversation(t), true, t);
  for (const t of ["/clear now", "/clearer", "clear", "/compact", "/dec"]) assert.equal(isNewConversation(t), false, t);
});

test("/resume, with or without a session, opens the picker; other names do not", () => {
  assert.equal(isResume("/resume"), true);
  assert.equal(isResume("/resume 4a0046d2"), true);
  assert.equal(isResume("/resumed"), false);
});

test("an answer saying a command shows only in Claude Code's terminal UI names the command", () => {
  // As Claude Code 2.1 answers them through the SDK.
  assert.equal(terminalOnly("/help isn't available in this environment."), "/help");
  assert.equal(terminalOnly("/plugin isn't available in this environment."), "/plugin");
  assert.equal(terminalOnly("28 MCP servers: 6 connected, 22 not connected, 0 disabled. Use `/mcp` in the terminal for details."), "/mcp");
  assert.equal(terminalOnly("/focus isn't available here yet"), undefined);
  assert.equal(terminalOnly("Current model: `Opus 5.5` (effort: high)\nUsage: /model <name>."), undefined);
});

test("the command opened in the terminal is the line typed for it, the last one, with its arguments", () => {
  const entries = [
    { kind: "command", text: "/permissions" },
    { kind: "user", text: "/mcp in a message" },
    { kind: "command", text: "/mcp" },
    { kind: "command", text: "/mcp enable slack" },
  ];
  assert.equal(typedCommand("/mcp", entries), "/mcp enable slack");
  assert.equal(typedCommand("/permissions", entries), "/permissions");
  assert.equal(typedCommand("/hooks", entries), "/hooks");
});
