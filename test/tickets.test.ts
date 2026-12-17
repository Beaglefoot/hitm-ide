import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findTickets } from "../src/core/markup.ts";
import { readsOnly, trackerAnswers } from "../src/core/ticketFetch.ts";
import { readRecords, writeRecord } from "../src/core/ticketStore.ts";
import {
  addCitation, applyChildren, applyFacts, canListChildren, emptyRecord, formatRecord, neighbours, parseRecord, quoteAround,
  statusClass, ticketCard, ticketGraph, type TicketRecord,
} from "../src/core/tickets.ts";

const facts = {
  found: true,
  title: "Gateway drops orders on reconnect",
  status: "In Progress",
  type: "Bug",
  url: "https://x.atlassian.net/browse/PLT-1",
  gist: "Orders sent during a reconnect are lost.",
  links: [
    { kind: "blocks", inverse: "is blocked by", key: "PLT-2", title: "Release gate", status: "To Do", issueType: "Task" },
    { kind: "parent", inverse: "child", key: "PLT-9", title: "Gateway epic", status: "In Progress" },
  ],
};

test("a record survives the file: fields with their source, gist, links and citations", () => {
  const r: TicketRecord = {
    key: "PLT-1",
    url: "https://x/browse/PLT-1",
    title: { value: 'Fix "quotes": and [brackets] # here', at: "2026-11-18T10:00:00.000Z", via: "fetch" },
    status: { value: "In Progress", at: "2026-11-18T11:00:00.000Z", via: "PLT-9" },
    fetched: "2026-11-18T10:00:00.000Z",
    gist: "Two\nlines become one.",
    links: [{ kind: "is blocked by", key: "PLT-2" }],
    cited: [{ at: "2026-11-18T09:00:00.000Z", session: "abc", entry: "e1", n: 4, quote: 'says "PLT-1": done' }],
  };
  const back = parseRecord(formatRecord(r));
  assert.deepEqual(back, { ...r, gist: "Two lines become one." });
  const side = { ...r, cited: [{ at: "t", session: "s2", entry: "e2", side: 3, quote: "q" }] };
  assert.deepEqual(parseRecord(formatRecord(side))?.cited, side.cited);
});

test("a hand-written record without provenance still reads", () => {
  const r = parseRecord("---\nkey: PLT-7\ntitle: Plain title\n---\n\nSome gist.\n\n## Links\n\n- relates to PLT-8\n");
  assert.equal(r?.title?.value, "Plain title");
  assert.equal(r?.gist, "Some gist.");
  assert.deepEqual(r?.links, [{ kind: "relates to", key: "PLT-8" }]);
  assert.equal(parseRecord("no front matter"), undefined);
});

test("a fetch fills the ticket and gives each linked ticket a stub with the link back", () => {
  const records = new Map<string, TicketRecord>();
  const changed = applyFacts(records, "PLT-1", facts, "2026-11-18T10:00:00.000Z", "fetch");
  assert.deepEqual(changed.sort(), ["PLT-1", "PLT-2", "PLT-9"]);
  const r = records.get("PLT-1")!;
  assert.equal(r.fetched, "2026-11-18T10:00:00.000Z");
  assert.deepEqual(r.status, { value: "In Progress", at: "2026-11-18T10:00:00.000Z", via: "fetch" });
  assert.deepEqual(r.links, [{ kind: "blocks", key: "PLT-2" }, { kind: "parent", key: "PLT-9" }]);
  const stub = records.get("PLT-2")!;
  assert.equal(stub.fetched, undefined);
  assert.deepEqual(stub.status, { value: "To Do", at: "2026-11-18T10:00:00.000Z", via: "PLT-1" });
  assert.equal(stub.type?.value, "Task");
  assert.deepEqual(stub.links, [{ kind: "is blocked by", key: "PLT-1" }]);
  assert.deepEqual(records.get("PLT-9")!.links, [{ kind: "child", key: "PLT-1" }]);
});

test("the newest value of a field wins, whatever its source", () => {
  const records = new Map<string, TicketRecord>();
  applyFacts(records, "PLT-2", { found: true, status: "Done", links: [] }, "2026-11-18T12:00:00.000Z", "fetch");
  // An older read of a neighbour does not overwrite what PLT-2's own fetch said.
  applyFacts(records, "PLT-1", facts, "2026-11-18T10:00:00.000Z", "fetch");
  assert.deepEqual(records.get("PLT-2")!.status, { value: "Done", at: "2026-11-18T12:00:00.000Z", via: "fetch" });
  // A newer one does, and the record says where it came from.
  applyFacts(records, "PLT-1", facts, "2026-11-18T13:00:00.000Z", "fetch");
  assert.deepEqual(records.get("PLT-2")!.status, { value: "To Do", at: "2026-11-18T13:00:00.000Z", via: "PLT-1" });
  // A fetched ticket keeps its own links: a neighbour's read adds no link back.
  assert.deepEqual(records.get("PLT-2")!.links, []);
});

test("a ticket the tracker does not know is marked, and its old fields stay", () => {
  const records = new Map<string, TicketRecord>();
  applyFacts(records, "PLT-1", facts, "2026-11-18T10:00:00.000Z", "fetch");
  applyFacts(records, "PLT-1", { found: false }, "2026-11-18T11:00:00.000Z", "fetch");
  assert.equal(records.get("PLT-1")!.missing, true);
  assert.equal(records.get("PLT-1")!.title?.value, facts.title);
});

test("a message cites a ticket once; the quote is the text around the key", () => {
  const r = emptyRecord("PLT-1");
  const c = { at: "2026-11-18T10:00:00.000Z", session: "s", entry: "e", quote: "x" };
  assert.equal(addCitation(r, c), true);
  assert.equal(addCitation(r, { ...c, at: "later" }), false);
  assert.equal(r.cited.length, 1);
  const long = `${"a ".repeat(100)}see [[T1]] and PLT-1 now ${"b ".repeat(100)}`;
  const q = quoteAround(long, "PLT-1");
  assert.ok(q.startsWith("…") && q.endsWith("…") && q.includes("see T1 and PLT-1 now"));
});

test("records are written as one file each, with a .gitignore, and read back", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "hitm-")), "tickets");
  const records = new Map<string, TicketRecord>();
  applyFacts(records, "PLT-1", facts, "2026-11-18T10:00:00.000Z", "fetch");
  for (const r of records.values()) writeRecord(dir, r);
  assert.deepEqual(readdirSync(dir).sort(), [".gitignore", "PLT-1.md", "PLT-2.md", "PLT-9.md"]);
  assert.match(readFileSync(join(dir, ".gitignore"), "utf8"), /^\*$/m);
  assert.deepEqual(readRecords(dir), records);
});

test("the graph reaches two hops, draws each pair once and dashes stubs", () => {
  const records = new Map<string, TicketRecord>();
  applyFacts(records, "PLT-1", facts, "2026-11-18T10:00:00.000Z", "fetch");
  applyFacts(records, "PLT-9", { found: true, status: "Done", links: [{ kind: "parent of", key: "PLT-1" }, { kind: "parent of", key: "PLT-5" }] }, "2026-11-18T10:00:00.000Z", "fetch");
  applyFacts(records, "PLT-5", { found: true, links: [{ kind: "relates to", key: "PLT-6" }] }, "2026-11-18T10:00:00.000Z", "fetch");
  const g = ticketGraph(records, "PLT-2");
  // PLT-2 → PLT-1 → PLT-9: two hops. PLT-5 is three hops out.
  assert.deepEqual(Object.values(g.nodes).sort(), ["PLT-1", "PLT-2", "PLT-9"]);
  const edges = g.source.split("\n").filter((l) => l.includes("-->"));
  assert.equal(edges.length, 2);
  assert.match(g.source, /class n0 todoStub/);
  assert.match(g.source, /class n\d done$/m);
  // An edge read from the far end keeps the direction it was written in.
  assert.ok(edges.some((l) => l.includes('|"blocks"|')));
});

test("a link known only from the other end shows in both directions", () => {
  const records = new Map<string, TicketRecord>();
  records.set("A-1", { ...emptyRecord("A-1"), fetched: "t", links: [{ kind: "blocks", key: "A-2" }] });
  records.set("A-2", { ...emptyRecord("A-2"), fetched: "t" });
  assert.deepEqual(neighbours(records, "A-2"), [{ kind: "← blocks", key: "A-1" }]);
});

test("graph labels keep quotes and markup characters literal", () => {
  const records = new Map<string, TicketRecord>([["A-1", { ...emptyRecord("A-1"), title: { value: 'say "hi" <b>#1</b>', at: "", via: "fetch" } }]]);
  assert.match(ticketGraph(records, "A-1").source, /say #34;hi#34; #60;b#62;#35;1#60;\/b#62;/);
});

test("statuses fall into rough categories for colour", () => {
  assert.equal(statusClass("Done"), "done");
  assert.equal(statusClass("In Review"), "active");
  assert.equal(statusClass("To Do"), "todo");
  assert.equal(statusClass(undefined), "unknown");
});

test("ticket keys in a text, each once, the same ones the panel links", () => {
  const s = { ticketUrl: "", ticketPrefixes: [] };
  assert.deepEqual(findTickets("PLT-1 blocks PLT-2; PLT-1 again, UTF-8 and plt-3 are not", s), ["PLT-1", "PLT-2"]);
  assert.deepEqual(findTickets("see https://x/browse/ABC-9 and ABC-9x", s), []);
  assert.deepEqual(findTickets("PLT-1 and DOI-2", { ticketUrl: "", ticketPrefixes: ["DOI"] }), ["DOI-2"]);
});

test("ticket lookups allow tools that read, not ones that write", () => {
  assert.equal(readsOnly("mcp__atlassian__getJiraIssue"), true);
  assert.equal(readsOnly("mcp__atlassian__searchJiraIssuesUsingJql"), true);
  assert.equal(readsOnly("mcp__atlassian__getAccessibleAtlassianResources"), true);
  assert.equal(readsOnly("mcp__atlassian__editJiraIssue"), false);
  assert.equal(readsOnly("mcp__atlassian__transitionJiraIssue"), false);
  assert.equal(readsOnly("mcp__atlassian__addOrEditJiraIssueComment"), false);
  assert.equal(readsOnly("Bash"), false);
});

const AT = "2026-11-23T10:00:00.000Z";
const kids = (n: number, from = 10) =>
  Array.from({ length: n }, (_, i) => ({ kind: "child", key: `PLT-${from + i}`, title: `Child ${i}`, status: "To Do", issueType: "Task" }));

test("listed children survive the file, with when they were listed and the tracker's count", () => {
  const r: TicketRecord = { ...emptyRecord("PLT-9"), children: ["PLT-10", "PLT-11"], childrenListed: AT, childrenTotal: 240 };
  assert.deepEqual(parseRecord(formatRecord(r)), r);
  // Listed and found none still reads as listed.
  const none: TicketRecord = { ...emptyRecord("PLT-9"), children: [], childrenListed: AT };
  assert.deepEqual(parseRecord(formatRecord(none)), none);
});

test("listing children gives each a stub with its parent, and a fetch of the epic keeps them", () => {
  const records = new Map<string, TicketRecord>();
  applyFacts(records, "PLT-9", { found: true, type: "Epic", links: [{ kind: "relates to", key: "PLT-50" }] }, AT, "fetch");
  const changed = applyChildren(records, "PLT-9", { children: kids(2), total: 2 }, AT);
  assert.deepEqual(changed.sort(), ["PLT-10", "PLT-11", "PLT-9"]);
  assert.deepEqual(records.get("PLT-9")!.children, ["PLT-10", "PLT-11"]);
  assert.equal(records.get("PLT-9")!.childrenTotal, undefined);
  assert.deepEqual(records.get("PLT-10")!.links, [{ kind: "parent", key: "PLT-9" }]);
  assert.equal(records.get("PLT-10")!.title!.via, "PLT-9");
  applyFacts(records, "PLT-9", { found: true, type: "Epic", links: [] }, "2026-11-23T11:00:00.000Z", "fetch");
  assert.deepEqual(records.get("PLT-9")!.children, ["PLT-10", "PLT-11"]);
});

test("the next listing replaces the children, and a stub that left loses its parent link", () => {
  const records = new Map<string, TicketRecord>();
  applyChildren(records, "PLT-9", { children: kids(2) }, AT);
  applyChildren(records, "PLT-9", { children: kids(1, 11), total: 300 }, "2026-11-23T11:00:00.000Z");
  assert.deepEqual(records.get("PLT-9")!.children, ["PLT-11"]);
  assert.equal(records.get("PLT-9")!.childrenTotal, 300);
  assert.deepEqual(records.get("PLT-10")!.links, []);
});

test("only epics list children, and not GitHub's, whose sub-issues come with the issue", () => {
  assert.ok(canListChildren("PLT-9", "Epic"));
  assert.ok(canListChildren("gitlab.example.com/data&6", "Epic"));
  assert.ok(!canListChildren("PLT-9", "Task"));
  assert.ok(!canListChildren("PLT-9", undefined));
  assert.ok(!canListChildren("github.com/o/r#5", "Epic"));
});

test("the graph folds an epic's children past eight into one box until it is expanded", () => {
  const records = new Map<string, TicketRecord>();
  applyChildren(records, "PLT-9", { children: kids(12) }, AT);
  const g = ticketGraph(records, "PLT-9");
  assert.equal(Object.keys(g.nodes).length, 9);
  assert.deepEqual(Object.values(g.folds), ["PLT-9"]);
  assert.match(g.source, /f0\["\+4 children"\]/);
  assert.match(g.source, /class f0 fold/);
  const open = ticketGraph(records, "PLT-9", 2, false, new Set(["PLT-9"]));
  assert.equal(Object.keys(open.nodes).length, 13);
  assert.deepEqual(open.folds, {});
  // From a child, its siblings are folded the same way.
  const fromChild = ticketGraph(records, "PLT-15");
  assert.ok(Object.values(fromChild.nodes).includes("PLT-15"));
  assert.deepEqual(Object.values(fromChild.folds), ["PLT-9"]);
  assert.equal(neighbours(records, "PLT-9").length, 12);
});

test("a lookup reached the tracker only when one of its MCP calls came back without an error", () => {
  const call = (id: string, name: string) => ({ type: "assistant", message: { content: [{ type: "tool_use", id, name }] } });
  const result = (id: string, is_error = false) => ({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, is_error }] } });
  // ToolSearch found nothing: the server was still connecting.
  assert.equal(trackerAnswers([call("a", "ToolSearch"), result("a")]), 0);
  assert.equal(trackerAnswers([call("b", "mcp__atlassian__getJiraIssue"), result("b", true)]), 0);
  assert.equal(trackerAnswers([call("a", "ToolSearch"), result("a"), call("b", "mcp__atlassian__getJiraIssue"), result("b")]), 1);
});

test("a ticket's origin is the first citation its record keeps (P41)", () => {
  const r = emptyRecord("PLT-1");
  assert.equal(ticketCard(r, false).origin, undefined);
  addCitation(r, { at: "2026-12-15T10:00:00Z", session: "s2", entry: "e2", quote: "later" });
  addCitation(r, { at: "2026-12-14T10:00:00Z", session: "s1", entry: "e1", quote: "PLT-1 drops orders" });
  assert.deepEqual(ticketCard(r, false).origin, { session: "s1", message: "e1", gist: "PLT-1 drops orders", of: "PLT-1" });
});
