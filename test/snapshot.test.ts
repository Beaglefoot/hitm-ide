import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureLedger } from "../src/core/snapshot.ts";

test("an empty ledger is created once, in the shape dec starts from", () => {
  const root = mkdtempSync(join(tmpdir(), "hitm-"));
  const path = join(root, ".claude", "decisions", "abc.json");
  ensureLedger(path, "abc");
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { project: root, session: "abc", next_id: 1, decisions: [] });
  writeFileSync(path, '{"kept": true}');
  ensureLedger(path, "abc");
  assert.equal(readFileSync(path, "utf8"), '{"kept": true}');
});
