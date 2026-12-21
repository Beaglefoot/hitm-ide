import { test } from "node:test";
import assert from "node:assert/strict";
import { labelPrompt, outline, parseLabels, turns, whereProposed } from "../src/core/outline.ts";
import type { Decision, Entry, PhaseKind, SideInfo, Snapshot, TermEntry } from "../src/core/types.ts";

let id = 0;
const user = (n: number, text: string, phase?: PhaseKind): Entry => ({ id: `u${n}`, kind: "user", text, n, ...(phase ? { phase } : {}) });
const reply = (text: string): Entry => ({ id: `a${++id}`, kind: "assistant", text });
const tool = (text: string, name = "Bash"): Entry => ({ id: `t${++id}`, kind: "tool", tool: name, text });
const d = (n: number, text: string): Decision => ({ id: n, status: "open", text, rec: "r", answer: "" });
const t = (n: number, idea: string, status: TermEntry["status"] = "open"): TermEntry => ({ id: n, status, idea, rec: "x", term: "", words: [] });
const snap = (decisions: Decision[] = [], terms: TermEntry[] = []): Snapshot => ({ sessionId: "s", project: "/p", terms, decisions });
const settings = { ticketUrl: "", ticketPrefixes: [] };

test("turns start at each user message; entries before the first belong to none", () => {
  const entries = [reply("hello"), user(1, "a"), tool("ls"), reply("b"), user(2, "c")];
  assert.deepEqual(
    turns(entries).map((x) => x.entries.map((e) => e.id)),
    [["u1", entries[2].id, entries[3].id], ["u2"]],
  );
});

test("back-to-back turns of one kind make one phase; unlabelled turns join the one before", () => {
  const entries = [user(1, "a", "designing"), user(2, "b", "designing"), user(3, "c", "building"), user(4, "d"), user(5, "e", "designing")];
  const phases = outline(entries, snap(), settings);
  assert.deepEqual(
    phases.map((p) => [p.phase, p.messages.map((m) => m.n)]),
    [
      ["designing", [1, 2]],
      ["building", [3, 4]],
      ["designing", [5]],
    ],
  );
});

test("turns before any label make an unlabelled phase", () => {
  const phases = outline([user(1, "a"), user(2, "b", "testing")], snap(), settings);
  assert.deepEqual(phases.map((p) => p.phase), [undefined, "testing"]);
});

test("a message shows its first line, cut", () => {
  const [p] = outline([user(1, "\n  Check P13 \nmore"), user(2, "x".repeat(150))], snap(), settings);
  assert.equal(p.messages[0].text, "Check P13");
  assert.equal(p.messages[1].text.length, 100);
});

test("items sit under the turn they came up in, in order", () => {
  const r1 = reply("We should ask [[D1]], see PLT-7");
  const propose = tool(`terms propose "The small card over a term" -w pop-up -r "hover card"`);
  const r2 = reply("PLT-7 again, and PLT-9");
  const entries = [user(1, "start", "designing"), r1, user(2, "go on", "designing"), propose, r2];
  const [p] = outline(entries, snap([d(1, "what?")], [t(4, "The small card over a term")]), settings);
  assert.deepEqual(
    p.messages.map((m) => m.items.map((i) => `${i.key}@${i.entryId}`)),
    [[`D1@${r1.id}`, `PLT-7@${r1.id}`], [`T4@${propose.id}`, `PLT-9@${r2.id}`]],
  );
});

test("a side discussion sits under the turn its passage was selected in, after what else came up there", () => {
  const r1 = reply("[[D1]] is open");
  const entries = [user(1, "start"), r1, user(2, "more")];
  const side = (n: number, anchorId: string): SideInfo => ({ id: n, anchorId, quote: "q", mode: "fork", status: "open", messages: 0, said: [] });
  const [p] = outline(entries, snap([d(1, "what?")]), settings, [side(2, "u2"), side(1, r1.id), side(3, "gone")]);
  assert.deepEqual(
    p.messages.map((m) => m.items.map((i) => i.key)),
    [["D1", "S1"], ["S2"]],
  );
});

test("a term is found by its propose call, not by other mentions", () => {
  const entries = [tool("terms check DESIGN.md"), tool(`terms propose 'It\\'s a box' -w a`)];
  assert.equal(whereProposed(entries, t(1, "The box at the bottom")), undefined);
  assert.equal(whereProposed(entries, t(2, "It's a box")), undefined, "too short before the quote mark");
  assert.equal(whereProposed([tool(`terms propose "The box at the bottom of the panel" -w x`)], t(3, "The box at the bottom of the panel")), `t${id}`);
});

test("the prompt shows each turn with its number, tools and reply, and the label before", () => {
  const p = labelPrompt(turns([user(3, "fix the build"), tool("npm test"), reply("Fixed.")]), "building");
  assert.match(p, /The turn before these was building/);
  assert.match(p, /M3: fix the build\nTools: Bash: npm test\nReply: Fixed\./);
});

test("labels are read for the numbers asked, from the fixed list only", () => {
  const got = parseLabels("M3 designing\nM4: Debugging\nM5 dancing\nM9 testing", [3, 4, 5]);
  assert.deepEqual([...got], [
    [3, "designing"],
    [4, "debugging"],
  ]);
});
