import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyLedger, ensureLedger } from "../src/core/snapshot.ts";

test("an empty ledger is created once, in the shape dec starts from", () => {
  const root = mkdtempSync(join(tmpdir(), "hitm-"));
  const path = join(root, ".claude", "decisions", "abc.json");
  ensureLedger(path, "abc");
  assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), { project: root, session: "abc", next_id: 1, decisions: [] });
  writeFileSync(path, '{"kept": true}');
  ensureLedger(path, "abc");
  assert.equal(readFileSync(path, "utf8"), '{"kept": true}');
});

test("a forked session gets a copy of the ledger under its own id, once", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "hitm-")), ".claude", "decisions");
  const from = join(dir, "old.json");
  ensureLedger(from, "old");
  writeFileSync(from, JSON.stringify({ project: "/p", session: "old", next_id: 2, decisions: [{ id: 1 }] }));
  const to = join(dir, "new.json");
  assert.equal(copyLedger(from, to, "new"), true);
  assert.deepEqual(JSON.parse(readFileSync(to, "utf8")), { project: "/p", session: "new", next_id: 2, decisions: [{ id: 1 }] });
  assert.equal(copyLedger(from, to, "new"), false);
  assert.equal(copyLedger(join(dir, "none.json"), join(dir, "x.json"), "x"), false);
});
