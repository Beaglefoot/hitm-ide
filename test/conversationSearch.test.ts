import { test } from "node:test";
import assert from "node:assert/strict";
import { hitPlace, lineSplitter, parseHit, sideOfHit } from "../src/core/conversationSearch.ts";

const hit = { session: "cdf890cd-1111", message: "u1", label: "S1.M2 (you)", who: "user", line: 2, column: 4, text: "the apple", modified: 5 };

test("a line of places search output is a hit, and its place reads as the index's", () => {
  const h = parseHit(JSON.stringify(hit));
  assert.deepEqual(h, hit);
  assert.equal(hitPlace(h!), "cdf890cd S1.M2 (you)");
  assert.equal(parseHit("not json"), undefined);
  assert.equal(parseHit(JSON.stringify({ session: "s" })), undefined);
});

test("output arriving in chunks is read a whole line at a time", () => {
  const lines: string[] = [];
  const split = lineSplitter((l) => lines.push(l));
  split.push('{"a":');
  assert.deepEqual(lines, []);
  split.push('1}\n{"b":2}\n\n{"c"');
  assert.deepEqual(lines, ['{"a":1}', '{"b":2}']);
  split.push(":3}");
  split.end();
  assert.deepEqual(lines, ['{"a":1}', '{"b":2}', '{"c":3}']);
});

test("a hit in a side discussion names its side and number, so it opens in the side panel (ADR 20261218-170606)", () => {
  assert.deepEqual(sideOfHit(hit), { side: 1, n: 2 });
  assert.equal(sideOfHit({ ...hit, label: "M3 (Claude)" }), undefined);
  assert.deepEqual(sideOfHit({ ...hit, label: "S2.M3 (you)" }), { side: 2, n: 3 });
  assert.equal(sideOfHit({ ...hit, label: "S2 (you)" }), undefined);
});
