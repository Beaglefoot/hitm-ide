import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMarkdown } from "../src/core/documents.ts";
import { refHover, refMarkdown, type RefAt } from "../src/core/hoverCard.ts";
import { DocumentReferences } from "../src/core/markup.ts";
import { documentCard, missingDocumentCard } from "../webview/cards.ts";

// References in a Markdown file a person wrote (P68): the panel's forms, minus
// the session's own (D3, M7) and a bare #12, with positions the editor can hover.
const plan = parseMarkdown(
  "PLAN.md",
  "/p/PLAN.md",
  "# Plan\n\n## Terms\n\n- [x] P26: Terms server\n- [ ] P68: Hover cards in files (needs: P26, P90)\n- [ ] P3: Third\n",
);
const issues = { origin: { host: "github.com", path: "o/r", forge: "github" as const }, hosts: { "github.com": "github" as const } };
const refs = new DocumentReferences(plan, { ticketUrl: "", ticketPrefixes: [], issues });

/** Each reference found as its text and kind:key. */
const found = (text: string) => {
  const lines = text.split("\n");
  return refs.find(text).map((r) => `${lines[r.line].slice(r.start, r.end)}=${r.ref.kind}:${r.ref.key}${r.ref.missing ? "!" : ""}`);
};

test("a document's items, headings, tickets and paths, where they are", () => {
  assert.deepEqual(found("See P68, [[P26]] and PLAN.md#terms.\nPLT-12 in src/a.ts:4, o/r#7."), [
    "P68=document:P68",
    "[[P26]]=document:P26",
    "PLAN.md#terms=document:PLAN.md#terms",
    "PLT-12=ticket:PLT-12",
    "src/a.ts:4=path:src/a.ts",
    "o/r#7=ticket:github.com/o/r#7",
  ]);
});

test("missing items count once the form says they are items; a plain one does not", () => {
  assert.deepEqual(found("P99, [[P99]], PLAN.md#nope, [[nothing]]"), ["[[P99]]=document:P99!", "PLAN.md#nope=document:PLAN.md#nope!"]);
});

test("the session's own references and a bare #12 are left out", () => {
  assert.deepEqual(found("[[D3]], [[M7]], [[S2]], [[T1]] and #12"), []);
});

test("fenced code is code; inline code counts only when it is wholly a path or a heading", () => {
  assert.deepEqual(found("```\nP68 src/a.ts:4\n```\n`P68` `src/a.ts:4` `PLAN.md#terms` `run src/a.ts`"), [
    "src/a.ts:4=path:src/a.ts",
    "PLAN.md#terms=document:PLAN.md#terms",
  ]);
});

test("a link's target to a heading is a reference", () => {
  assert.deepEqual(found("[terms](PLAN.md#terms)"), ["PLAN.md#terms=document:PLAN.md#terms"]);
});

/** What a card reads as, tags, entities and Markdown marks left out. */
const words = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/\]\([^)]*\)/g, "")
    .replace(/&nbsp;|&ensp;/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\*\*|^- |\n- /g, " ")
    .replace(/[[\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const item = (key: string) => plan.find((i) => i.key === key);

test("a document reference's hover card reads as its panel card, with Open for the panel's click", () => {
  const p68 = item("P68")!;
  const at: RefAt = { kind: "document", item: p68, needs: (p68.needs ?? []).map((key) => ({ key, item: item(key) })) };
  const panel = words(documentCard(p68, item)).replace(/ Click to open PLAN\.md:6\.$/, "");
  // The panel's Go to definition is the editor's Open.
  assert.equal(words(refHover(at, {})).replace(/ Open Find references$/, " Go to definition Find references"), panel);
});

test("a missing reference's hover card reads as its panel card", () => {
  for (const key of ["P99", "PLAN.md#nope"]) {
    const lookedIn = ["PLAN.md"];
    assert.equal(words(refHover({ kind: "missing", key, lookedIn }, {})), words(missingDocumentCard(key, lookedIn)));
  }
});

test("the server's plain hover has no HTML, for editors that draw it as it comes", () => {
  const ats: RefAt[] = [
    { kind: "document", item: item("P68")!, needs: [{ key: "P26", item: item("P26") }, { key: "P90" }] },
    { kind: "ticket", key: "PLT-12", label: "PLT-12", root: "/p", url: "https://t/PLT-12" },
    { kind: "file", path: "/p/src/a.ts", label: "src/a.ts", line: 4 },
  ];
  for (const at of ats) assert.doesNotMatch(refMarkdown(at), /<[a-z]/);
  assert.match(refMarkdown(ats[2]), /\(file:\/\/\/p\/src\/a\.ts#L4\)/);
});

test("a ticket with no record shows its key and the tracker's link, and nothing to fetch", () => {
  const card = refHover({ kind: "ticket", key: "PLT-12", label: "PLT-12", root: "/p", url: "https://t/PLT-12" }, {});
  assert.match(card, /Not fetched yet/);
  // The editor's own line for the ticket's link opens it, so the card has no Open.
  assert.doesNotMatch(card, /href=|command:/);
});

test("a document reference's card ends with Open and Find references, its file named once, in its head", () => {
  const p26 = item("P26")!;
  const card = refHover({ kind: "document", item: p26, needs: [] }, {});
  assert.match(words(card), /Open Find references$/);
  assert.doesNotMatch(card, /PLAN\.md:5/);
  // P40: Find references asks for the item by its key, in the project of its file's folder.
  const args = encodeURIComponent(JSON.stringify([p26.path.slice(0, p26.path.lastIndexOf("/")), "document", "P26", true]));
  assert.ok(card.includes(`command:hitm.showRef?${args}`));
});

test("a ticket's card has the panel's buttons, Open left to the editor's link line", () => {
  const at: RefAt = { kind: "ticket", key: "PLT-12", label: "PLT-12", root: "/p", url: "https://t/PLT-12" };
  const actions = { fetchCost: "2k tokens", listCost: "40k tokens", fetching: false, listing: false, linked: true };
  const card = words(refHover(at, {}, undefined, actions));
  assert.match(card, /Fetch · 2k tokens List children · 40k tokens Show graph Find references$/);
  assert.doesNotMatch(card, /Open/);
  const busy = words(refHover(at, {}, undefined, { ...actions, fetching: true, listing: true, linked: false }));
  assert.match(busy, /Fetching…/);
  assert.match(busy, /Listing children…/);
  assert.doesNotMatch(busy, /Fetch ·|List children ·|Show graph/);
});

test("a ticket's buttons run the window's commands with its project and key", () => {
  const at: RefAt = { kind: "ticket", key: "PLT-12", label: "PLT-12", root: "/p" };
  const card = refHover(at, {}, undefined, { fetchCost: "2k", fetching: false, listing: false, linked: false });
  assert.ok(card.includes(`command:hitm.fetchTicket?${encodeURIComponent(JSON.stringify(["/p", "PLT-12"]))}`));
});

test("with prefixes listed, a key counts where its prefix is listed or it has a record", () => {
  const listed = new DocumentReferences(plan, { ticketUrl: "", ticketPrefixes: ["PLT"], recorded: new Set(["INFRA-12"]) });
  const keys = listed.find("PLT-1 blocks INFRA-12; INFRA-13 and COVID-19 are not tickets").map((r) => r.ref.key);
  assert.deepEqual(keys, ["PLT-1", "INFRA-12"]);
});
