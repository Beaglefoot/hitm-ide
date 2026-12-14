import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSetup } from "../src/core/manualTest.ts";

// P95: what a manual test opens in the development window.

test("files resolve against the project, at a 1-based line and column; a bare path opens at the top", () => {
  const setup = parseSetup(JSON.stringify({ files: [{ path: "DESIGN.md", line: 413, column: 7 }, "src/a.ts", { path: "/abs/b.ts", line: 2 }] }), "/p");
  assert.deepEqual(setup?.files, [
    { path: "/p/DESIGN.md", line: 413, column: 7 },
    { path: "/p/src/a.ts", line: 1, column: 1 },
    { path: "/abs/b.ts", line: 2, column: 1 },
  ]);
  assert.equal(setup?.close, false);
});

test("sessions open at a message when one is named", () => {
  const setup = parseSetup(JSON.stringify({ sessions: [{ id: "s1", message: "m1" }, "s2", { id: "s3", message: "" }] }), "/p");
  assert.deepEqual(setup?.sessions, [{ id: "s1", message: "m1" }, { id: "s2" }, { id: "s3" }]);
});

test("entries that are not what they should be are left out; close only when true", () => {
  const setup = parseSetup(JSON.stringify({ files: [{ line: 3 }, "", 7, { path: "a.md", line: 0, column: -2 }], sessions: [{}, 5], close: "yes" }), "/p");
  assert.deepEqual(setup, { files: [{ path: "/p/a.md", line: 1, column: 1 }], sessions: [], close: false });
  assert.equal(parseSetup('{"close": true}', "/p")?.close, true);
});

test("text that is not a JSON object is no setup", () => {
  for (const text of ["", "{", "[]", "null", '"files"']) assert.equal(parseSetup(text, "/p"), undefined, text);
});
