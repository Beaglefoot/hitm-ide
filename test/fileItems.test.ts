import { test } from "node:test";
import assert from "node:assert/strict";
import { fileItems, placesHere, type FileHit, type FileRef } from "../src/core/fileItems.ts";
import type { DocItem, TermEntry } from "../src/core/types.ts";

// P96: what the focused file holds, for the Lists sidebar.

const card: TermEntry = { id: 1, status: "settled", idea: "The small card", rec: "hover card", term: "hover card", words: ["hover card", "pop-up"] };
const diagram: TermEntry = { id: 2, status: "settled", idea: "A drawing", rec: "diagram", term: "diagram", words: ["diagram", "picture"] };
const open: TermEntry = { id: 6, status: "open", idea: "test idea", rec: "foo", term: "", words: ["foo", "bar"] };
const hit = (entry: TermEntry, word: string, line: number, start = 0): FileHit => ({ entry, word, line, start });
const adr = { key: "adr:20261208-160128", path: "/p/docs/decisions/a.md", line: 1, text: "The sidebar is one webview", decision: { id: "20261208-160128" } } as unknown as DocItem;
const plan = { key: "P93", path: "/p/PLAN.md", line: 76, text: "Code names" } as unknown as DocItem;

test("a term once, counted, at its first place; one with a retired word first, then in the file's order", () => {
  const { terms } = fileItems([hit(diagram, "diagram", 3), hit(open, "foo", 1), hit(card, "hover card", 9), hit(card, "pop-up", 5, 4), hit(diagram, "diagram", 2)], []);
  assert.deepEqual(
    terms.map((t) => [t.entry.id, t.places, t.line, t.retired]),
    [
      [1, 2, 6, true],
      [6, 1, 2, false],
      [2, 2, 3, false],
    ],
  );
});

test("an open entry's words are never retired", () => {
  assert.equal(fileItems([hit(open, "bar", 0)], []).terms[0].retired, false);
});

test("document references and tickets once each, counted, at their first place; missing references and paths left out", () => {
  const refs: FileRef[] = [
    { line: 7, start: 0, at: { kind: "document", item: plan, needs: [] } },
    { line: 2, start: 5, at: { kind: "document", item: adr, needs: [] } },
    { line: 4, start: 0, at: { kind: "document", item: plan, needs: [] } },
    { line: 1, start: 0, at: { kind: "ticket", key: "PLT-1", label: "PLT-1", root: "/p" } },
    { line: 3, start: 0, at: { kind: "missing", key: "P999", lookedIn: [] } },
    { line: 3, start: 9, at: { kind: "file", path: "/p/a.ts", label: "a.ts" } },
  ];
  const { documents, tickets } = fileItems([], refs);
  assert.deepEqual(
    documents.map((d) => [d.item.key, d.places, d.line]),
    [
      ["adr:20261208-160128", 1, 3],
      ["P93", 2, 5],
    ],
  );
  assert.deepEqual(tickets, [{ key: "PLT-1", places: 1, line: 2 }]);
});

test("a row says how often the file has its item", () => {
  assert.equal(placesHere(1), "1 place");
  assert.equal(placesHere(3), "3 places");
});
