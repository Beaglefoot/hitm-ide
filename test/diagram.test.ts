import { test } from "node:test";
import assert from "node:assert/strict";
import { bindDiagram, REF_END, REF_START, splitMarked } from "../src/core/diagram.ts";

const names: Record<string, string> = { T1: "hover card", "hover card": "hover card", "D(3)": "a (b)" };
const resolve = (inner: string) => ({ ref: inner, label: names[inner] ?? inner });

test("each [[…]] in a label becomes its label between marks, numbered in order", () => {
  const { source, refs } = bindDiagram('flowchart LR\n  A["[[T1]]"] --> B[see [[hover card]]]', resolve);
  assert.deepEqual(refs, ["T1", "hover card"]);
  assert.equal(source.replace(/[\u2061-\u2064]/g, ""), 'flowchart LR\n  A["hover card"] --> B[see hover card]');
  assert.equal(source.split(REF_START).length, 3);
  assert.equal(source.split(REF_END).length, 3);
});

test("Mermaid's own [[subroutine]] box is left alone", () => {
  const { source, refs } = bindDiagram("flowchart LR\n  A[[Load]] --> B[[[T1]]]", resolve);
  assert.deepEqual(refs, ["T1"]);
  assert.match(source, /A\[\[Load\]\]/);
  assert.equal(source.replace(/[\u2061-\u2064]/g, ""), "flowchart LR\n  A[[Load]] --> B[hover card]");
});

test("a label other than what was written is escaped for Mermaid", () => {
  const { source } = bindDiagram('A["[[D(3)]]"]', resolve);
  assert.equal(source.replace(/[\u2061-\u2064]/g, ""), 'A["a #40;b#41;"]');
});

test("drawn text splits into plain text and references, marks dropped", () => {
  const { source } = bindDiagram("x [[T1]] y [[hover card]]", resolve);
  assert.deepEqual(splitMarked([source]), [
    [{ text: "x " }, { text: "hover card", ref: 0 }, { text: " y " }, { text: "hover card", ref: 1 }],
  ]);
});

test("a reference split across nodes, one word per <tspan>, marks each node's share", () => {
  const { source } = bindDiagram("[[T1]] then", resolve);
  const [first, rest] = [source.slice(0, source.indexOf(" ")), source.slice(source.indexOf(" ") + 1)];
  assert.deepEqual(splitMarked([first, rest]), [[{ text: "hover", ref: 0 }], [{ text: "card", ref: 0 }, { text: " then" }]]);
});

test("numbers past one bit are read back", () => {
  const many = Array.from({ length: 6 }, (_, i) => `[[r${i}]]`).join(" ");
  const pieces = splitMarked([bindDiagram(many, resolve).source])[0].filter((p) => p.ref !== undefined);
  assert.deepEqual(pieces.map((p) => [p.text, p.ref]), [0, 1, 2, 3, 4, 5].map((i) => [`r${i}`, i]));
});

test("text without marks comes back as it was", () => {
  assert.deepEqual(splitMarked(["plain", ""]), [[{ text: "plain" }], []]);
});
