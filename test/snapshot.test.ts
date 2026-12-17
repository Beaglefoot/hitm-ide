import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyLedger, ensureLedger, localTermsPath, parseDecisions, parseTerms } from "../src/core/snapshot.ts";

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

test("terms keyed by term take their numbers from the local file", () => {
  const shared = {
    version: 2,
    entries: {
      "hover card": { status: "settled", idea: "a card", rec: "hover card", term: "hover card", words: ["pop-up", "hover card"] },
      lens: { idea: "a lens", rec: "lens", words: ["lens", "glass"] },
    },
  };
  assert.deepEqual(parseTerms(shared, { next_id: 9, ids: { "hover card": 1, lens: 4 } }), [
    { id: 1, status: "settled", idea: "a card", rec: "hover card", term: "hover card", words: ["pop-up", "hover card"] },
    { id: 4, status: "open", idea: "a lens", rec: "lens", term: "", words: ["lens", "glass"] },
  ]);
});

test("terms new to this clone are numbered as the terms tool numbers them: next, oldest first", () => {
  const shared = {
    version: 2,
    entries: {
      zoom: { idea: "z", rec: "zoom", words: ["zoom"], created: "2026-02-02 10:00" },
      alpha: { idea: "a", rec: "alpha", words: ["alpha"], created: "2026-01-01 10:00" },
      beta: { idea: "b", rec: "beta", words: ["beta"], created: "2026-01-01 10:00" },
      card: { idea: "c", rec: "card", words: ["card"] },
    },
  };
  const ids = parseTerms(shared, { next_id: 5, ids: { card: 2 } }).map((t) => [t.rec, t.id]);
  assert.deepEqual(ids, [["card", 2], ["alpha", 5], ["beta", 6], ["zoom", 7]]);
  assert.deepEqual(parseTerms(shared).map((t) => t.id), [1, 2, 3, 4]);
});

test("not this idea here marks come with their entry", () => {
  const mark = { path: "docs/api.md", word: "pop-up", near: "shows a pop-up when" };
  const shared = { version: 2, entries: { card: { idea: "c", rec: "card", words: ["card", "pop-up"], not_here: [mark, "junk"] } } };
  assert.deepEqual(parseTerms(shared)[0].notHere, [mark]);
});

test("a term list in the old single file keeps its numbers", () => {
  const old = { next_id: 3, entries: [{ id: 2, status: "open", idea: "i", rec: "r", term: "", words: { r: [], s: [] } }] };
  assert.deepEqual(parseTerms(old), [{ id: 2, status: "open", idea: "i", rec: "r", term: "", words: ["r", "s"] }]);
  assert.deepEqual(parseTerms(undefined), []);
});

test("the local term file sits next to the list", () => {
  assert.equal(localTermsPath(join("/p", ".claude", "terms.json")), join("/p", ".claude", "terms.local.json"));
});

test("a term's and a decision's origin come with them, as terms and dec record it (P41)", () => {
  const origin = { session: "aaaa1111-2222-3333-4444-555555555555", message: "u1", gist: "the pop-up is the hover card" };
  const [term] = parseTerms({ entries: { "hover card": { status: "settled", term: "hover card", words: ["hover card"], origin } } }, { ids: { "hover card": 1 } });
  // Each is named as the note where Go to origin lands names it.
  assert.deepEqual(term.origin, { ...origin, of: "hover card · T1" });
  const [decided, plain] = parseDecisions({ decisions: [{ id: 1, status: "decided", text: "Where", answer: "here", origin }, { id: 2, status: "open", text: "When", origin: { gist: "no session" } }] });
  assert.deepEqual(decided.origin, { ...origin, of: "D1: Where" });
  assert.equal(plain.origin, undefined);
});
