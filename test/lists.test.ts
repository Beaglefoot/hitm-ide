import { test } from "node:test";
import assert from "node:assert/strict";
import { decisionRows, settleChoices, sideRows, termRows, ticketRows, unmentionedTickets, whereRaised } from "../src/core/lists.ts";
import { emptyRecord, type TicketRecord } from "../src/core/tickets.ts";
import type { Decision, Entry, Snapshot, TermEntry } from "../src/core/types.ts";

const d = (id: number, status: "open" | "decided", text = `decision ${id}`): Decision => ({ id, status, text, rec: "r", answer: "" });
const t = (id: number, status: TermEntry["status"], term: string, words: string[], rec = term): TermEntry => ({ id, status, idea: "i", rec, term, words });
const snap = (decisions: Decision[], terms: TermEntry[] = []): Snapshot => ({ sessionId: "s", project: "/p", terms, decisions });

test("open decisions oldest first; decided ones newest first", () => {
  const rows = decisionRows(snap([d(3, "decided"), d(2, "open"), d(1, "open"), d(4, "decided")]));
  assert.deepEqual(rows.open.map((x) => x.id), [1, 2]);
  assert.deepEqual(rows.decided.map((x) => x.id), [4, 3]);
});

test("terms: open proposals and settled terms, dismissed ones left out", () => {
  const rows = termRows(snap([], [t(2, "settled", "hover card", ["hover card", "pop-up"]), t(1, "open", "", ["a", "b"], "a"), t(3, "dismissed", "", ["x"]), t(4, "settled", "diagram", ["diagram"])]));
  assert.deepEqual(rows.open.map((x) => x.id), [1]);
  assert.deepEqual(rows.settled.map((x) => x.term), ["diagram", "hover card"]);
});

test("side discussions oldest first, open apart from merged", () => {
  const side = (id: number, status: "open" | "merged") => ({ id, anchorId: "e", quote: "q", mode: "fork" as const, status, messages: 1 });
  const rows = sideRows([side(3, "open"), side(1, "merged"), side(2, "open"), side(4, "merged")]);
  assert.deepEqual(rows.open.map((s) => s.id), [2, 3]);
  assert.deepEqual(rows.merged.map((s) => s.id), [1, 4]);
});

test("settling offers the recommendation first, each word once, no patterns", () => {
  assert.deepEqual(settleChoices(t(1, "open", "", ["pop-up", "Hover card", "hover summar*"], "hover card")), ["hover card", "pop-up"]);
});

test("tickets cited in this conversation, newest first", () => {
  const r = (key: string, ...cites: Array<[string, string]>): TicketRecord => ({
    ...emptyRecord(key),
    cited: cites.map(([session, at]) => ({ at, session, entry: "e", quote: "" })),
  });
  const rows = ticketRows([r("A-1", ["main", "1"]), r("A-2", ["other", "9"]), r("A-3", ["main", "2"], ["side", "5"])], new Set(["main", "side"]));
  assert.deepEqual(rows.map((x) => x.key), ["A-3", "A-1"]);
  assert.equal(rows[0].last.at, "5");
});

test("unmentioned: tickets linked at any distance from cited ones, not cited, known to exist", () => {
  const rec = (key: string, links: string[], missing = false): TicketRecord => ({
    ...emptyRecord(key),
    links: links.map((k) => ({ kind: "relates to", key: k })),
    ...(missing ? { missing } : {}),
  });
  const records = new Map(
    [rec("A-1", ["A-2", "A-10"]), rec("A-2", ["A-3"]), rec("A-3", []), rec("A-10", [], true), rec("B-1", ["A-1"]), rec("C-1", [])].map((r) => [r.key, r]),
  );
  // A-2 and A-3 by links; B-1 links to A-1 from its side; A-10 does not exist; C-1 is unrelated.
  assert.deepEqual(unmentionedTickets(records, ["A-1"]), ["A-2", "A-3", "B-1"]);
  assert.deepEqual(unmentionedTickets(records, ["A-1", "A-2"]), ["A-3", "B-1"]);
  // A link to a ticket with no record is not listed: nothing is known of it.
  assert.deepEqual(unmentionedTickets(new Map([["A-1", rec("A-1", ["Z-9"])]]), ["A-1"]), []);
});

test("a decision was raised in the first reply citing it, else its dec add call", () => {
  const e = (id: string, kind: Entry["kind"], text: string): Entry => ({ id, kind, text });
  const entries = [
    e("1", "tool", "dec add Where the lists live -r native"),
    e("2", "assistant", "Something else [[D12]]"),
    e("3", "assistant", "Choose: [[D1]] lists, [[#2]] storage"),
  ];
  assert.equal(whereRaised(entries, d(1, "open", "Where the lists live")), "3");
  assert.equal(whereRaised(entries, d(2, "open")), "3");
  assert.equal(whereRaised(entries.slice(0, 2), d(1, "open", "Where the lists live")), "1");
  assert.equal(whereRaised(entries, d(7, "open")), undefined);
});

test("a reply written without the markup instructions raises a decision by citing it plainly", () => {
  const cli = (id: string, text: string): Entry => ({ id, kind: "assistant", text, unmarked: true });
  const entries = [cli("1", "See D12 and dec 30"), cli("2", "Open: D3, and dec 1"), { id: "3", kind: "assistant" as const, text: "D2 here" }];
  assert.equal(whereRaised(entries, d(3, "open")), "2");
  assert.equal(whereRaised(entries, d(1, "open")), "2");
  assert.equal(whereRaised(entries, d(2, "open")), undefined);
});
