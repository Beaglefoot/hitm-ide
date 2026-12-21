import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { refCompletions } from "../src/core/complete.ts";
import { decisionsSignature, DocumentIndex, mergeItems, parseDecision, parseMarkdown } from "../src/core/documents.ts";
import { adrFile, DocumentStore } from "../src/core/documentStore.ts";
import { scmInputFolder } from "../src/core/files.ts";
import { refHover, refMarkdown, type RefAt } from "../src/core/hoverCard.ts";
import { citedDecisions, createMarkup, DocumentReferences } from "../src/core/markup.ts";
import { DECISIONS_PROMPT, markupPrompt } from "../src/core/prompt.ts";
import type { DocItem, Snapshot } from "../src/core/types.ts";
import { parseDecisions } from "../src/core/snapshot.ts";
import { decisionCard, documentCard, missingDocumentCard } from "../webview/cards.ts";

// Lasting decisions (P32): one file each in docs/decisions/, read whole into one
// document reference keyed adr:<id>, cited as [[adr:id]] or ADR id.

const FORK = `---
id: 20261106-163402
status: active          # or: replaced by 20261201-090000
date: 2026-11-06
topic: side-discussions
origin: session cdf890cd #12
---
# Side discussions fork the main session

A side discussion starts as a [fork](https://example.com) of the main session.

## Why
The reasons.
`;

const OLD = `---
status: replaced by 20261106-163402
topic: side-discussions
---
# Side discussions start empty
`;

const read = (file: string, text: string) => parseDecision(file, `/p/${file}`, text);
const fork = read("docs/decisions/20261106-163402-side-discussions-fork.md", FORK)!;
const old = read("docs/decisions/20261101-090000-side-empty.md", OLD)!;
const items: DocItem[] = [fork, old];
const get = (key: string) => items.find((i) => i.key === key);

test("a decision file is one item: its id, title, opening paragraph and front matter", () => {
  assert.deepEqual(fork, {
    key: "adr:20261106-163402",
    file: "docs/decisions/20261106-163402-side-discussions-fork.md",
    path: "/p/docs/decisions/20261106-163402-side-discussions-fork.md",
    line: 8,
    text: "Side discussions fork the main session",
    context: "A side discussion starts as a fork of the main session.",
    decision: { id: "20261106-163402", status: "active", replaced: false, date: "2026-11-06", topic: "side-discussions", origin: { session: "cdf890cd", number: 12, of: "ADR 20261106-163402: Side discussions fork the main session" } },
  });
  // No id in the front matter: the file's name gives it.
  assert.equal(old.key, "adr:20261101-090000");
  assert.deepEqual(old.decision, { id: "20261101-090000", status: "replaced by 20261106-163402", replaced: true, replacedBy: "20261106-163402", topic: "side-discussions" });
});

test("an ADR's origin names its session and message, and its gist keeps a # inside the quotes (P41)", () => {
  const text = [
    "---",
    "id: 20261217-120000",
    "origin: session aaaa1111-2222-3333-4444-555555555555 message bbbb1111-2222-3333-4444-555555555555",
    'gist: "Should the cache stay? (#1) → \\"agree\\""',
    "topic: cache # a comment",
    "---",
    "# Keep the cache",
  ].join("\n");
  const d = read("docs/decisions/20261217-120000-keep-the-cache.md", text)!.decision!;
  assert.deepEqual(d.origin, {
    session: "aaaa1111-2222-3333-4444-555555555555",
    message: "bbbb1111-2222-3333-4444-555555555555",
    gist: 'Should the cache stay? (#1) → "agree"',
    of: "ADR 20261217-120000: Keep the cache",
  });
  assert.equal(d.topic, "cache");
  const card = documentCard(read("docs/decisions/20261217-120000-keep-the-cache.md", text)!);
  assert.match(card, /data-action="go-to-origin" data-session="aaaa1111-2222-3333-4444-555555555555" data-message="bbbb1111-2222-3333-4444-555555555555"/);
});

test("a hand-written file needs no front matter or heading; a file with no id is not a decision", () => {
  const plain = read("docs/decisions/20261106-170000-keep-the-cache.md", "```\n# not the title\n```\nWe keep the cache.\n")!;
  assert.equal(plain.text, "keep the cache");
  assert.equal(plain.decision?.status, "active");
  assert.equal(plain.context, "We keep the cache.");
  assert.equal(read("docs/decisions/notes.md", "# Notes\n"), undefined);
  assert.equal(read("docs/decisions/INDEX.md", "---\nid: 20261106-163402\n---\n# Decisions\n"), undefined);
  assert.equal(read("docs/decisions/old/20261106-163402-x.md", FORK), undefined);
  assert.equal(read("docs/20261106-163402-x.md", FORK), undefined);
});

test("a decision file's headings are document references too", () => {
  const keys = parseMarkdown(fork.file, fork.path, FORK).map((i) => i.key);
  assert.deepEqual(keys, ["adr:20261106-163402", `${fork.file}#side-discussions-fork-the-main-session`, `${fork.file}#why`]);
});

test("a decision is found by [[adr:id]] or ADR id, and a missing one was looked for in the folder", () => {
  const index = new DocumentIndex(items);
  assert.equal(index.decisionKey("adr:20261106-163402"), "adr:20261106-163402");
  assert.equal(index.decisionKey("ADR 20261106-163402"), "adr:20261106-163402");
  assert.equal(index.decisionKey("ADR 2026-11-06"), undefined);
  assert.deepEqual(index.lookedIn("adr:20990101-000000"), ["docs/decisions/"]);
  assert.deepEqual(index.prefixes, []);
});

const markup = createMarkup({ ticketUrl: "", ticketPrefixes: [] });
const snapshot: Snapshot = { sessionId: "s", project: "/p", terms: [], decisions: [], documents: items };
const render = (text: string) => markup.render(text, snapshot);

test("in the panel, [[adr:id]] reads as the decision's title, and is red when no file has it", () => {
  assert.match(render("See [[adr:20261106-163402]]."), /data-kind="document" data-key="adr:20261106-163402"[^>]*>Side discussions fork the main session</);
  assert.match(render("[[adr:20990101-000000]]"), /ref-missing" data-kind="document" data-key="adr:20990101-000000"[^>]*>adr:20990101-000000</);
});

test("in the panel, ADR id is linked as written, only where the decision exists and in capitals", () => {
  assert.match(render("Per ADR 20261106-163402, we fork."), /data-key="adr:20261106-163402"[^>]*>ADR 20261106-163402</);
  assert.doesNotMatch(render("ADR 20990101-000000 and adr 20261106-163402"), /ref-document/);
});

test("in a document, both forms are references; in inline code ADR id is a mention", () => {
  const refs = new DocumentReferences(items, { ticketUrl: "", ticketPrefixes: [] });
  const text = "[[adr:20261106-163402]], ADR 20261101-090000, [[adr:20990101-000000]], `ADR 20261106-163402`";
  assert.deepEqual(
    refs.find(text).map((r) => `${text.slice(r.start, r.end)}=${r.ref.key}${r.ref.missing ? "!" : ""}`),
    ["[[adr:20261106-163402]]=adr:20261106-163402", "ADR 20261101-090000=adr:20261101-090000", "[[adr:20990101-000000]]=adr:20990101-000000!"],
  );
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

test("a decision's card: id, status, topic, title, date and opening paragraph", () => {
  assert.equal(
    words(documentCard(fork, get)),
    "ADR 20261106-163402 active side-discussions Side discussions fork the main session Decided 2026-11-06. " +
      "A side discussion starts as a fork of the main session. Go to definition Find references Go to origin Click to open docs/decisions/20261106-163402-side-discussions-fork.md.",
  );
});

test("a replaced decision's card says so and names what replaced it, or that no file has it", () => {
  assert.match(words(documentCard(old, get)), /^ADR 20261101-090000 replaced side-discussions .* Replaced by ADR 20261106-163402 Side discussions fork the main session /);
  assert.match(documentCard(old, get), /data-action="open-file" data-path="\/p\/docs\/decisions\/20261106-163402-side-discussions-fork\.md" data-line="8"/);
  assert.match(words(documentCard(old)), /Replaced by ADR 20261106-163402 not found/);
});

test("the editor's card reads as the panel's, with Open for the panel's click", () => {
  for (const item of items) {
    const replacedBy = item.decision?.replacedBy ? get(`adr:${item.decision.replacedBy}`) : undefined;
    const at: RefAt = { kind: "document", item, needs: [], ...(replacedBy ? { replacedBy } : {}) };
    const panel = words(documentCard(item, get)).replace(/ Click to open \S+\.$/, "");
    // The panel's Go to definition is the editor's Open.
    assert.equal(words(refHover(at, {})).replace(/ Open Find references( Go to origin)?$/, " Go to definition Find references$1"), panel);
    assert.doesNotMatch(refMarkdown(at), /<[a-z]/);
  }
  const key = "adr:20990101-000000";
  const lookedIn = ["docs/decisions/"];
  assert.equal(words(refHover({ kind: "missing", key, lookedIn }, {})), "No decision ADR 20990101-000000 in docs/decisions/.");
  assert.equal(words(missingDocumentCard(key, lookedIn)), "No decision ADR 20990101-000000 in docs/decisions/.");
});

test("two files with one id: the first is kept and its card names the other", () => {
  const twin = read("docs/decisions/20261106-163402-twin.md", "# Twin\n")!;
  const [kept] = mergeItems([[fork], [twin]]);
  assert.match(words(documentCard(kept)), /The same id is in docs\/decisions\/20261106-163402-twin\.md:1 ?: one needs a new id\./);
});

test("completion offers a decision by title or id and inserts [[adr:id]]", () => {
  const src = { decisions: [], terms: [], tickets: [], messages: [], sides: [], documents: items };
  const found = refCompletions(src, "20261106");
  assert.equal(found[0].label, "Side discussions fork the main session");
  assert.equal(found[0].insert, "[[adr:20261106-163402]]");
  assert.equal(found[0].detail, "ADR 20261106-163402");
  assert.equal(refCompletions(src, "fork")[0].insert, "[[adr:20261106-163402]]");
});

test("the markup prompt tells Claude about decision files only when the project has some", () => {
  assert.ok(!markupPrompt([]).includes(DECISIONS_PROMPT));
  assert.ok(markupPrompt([], true).endsWith(DECISIONS_PROMPT));
  assert.match(markupPrompt([{ prefix: "P", files: ["PLAN.md"] }], true), /P13 for item P13 in PLAN\.md[^\n]*\n- The project keeps lasting decisions/);
});

test("the index is written again only when what it lists changes", () => {
  const before = decisionsSignature([[fork], [old]]);
  assert.equal(decisionsSignature([[old], [fork]]), before);
  const edited = read(fork.file, FORK.replace("The reasons.", "Other reasons."))!;
  assert.equal(decisionsSignature([[edited], [old]]), before);
  const renamed = read(fork.file, FORK.replace("# Side discussions fork", "# Side discussions branch"))!;
  assert.notEqual(decisionsSignature([[renamed], [old]]), before);
  assert.equal(decisionsSignature([[]]), "");
});

test("the store reads decision files with the project's other Markdown, and keeps what they say", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hitm-decisions-"));
  mkdirSync(join(dir, "docs", "decisions"), { recursive: true });
  writeFileSync(join(dir, "docs", "decisions", "20261106-163402-side-discussions-fork.md"), FORK);
  writeFileSync(join(dir, "docs", "decisions", "INDEX.md"), "# Decisions\n\n- [ADR 20261106-163402](20261106-163402-side-discussions-fork.md) Side discussions fork\n");
  const store = new DocumentStore(dir);
  const found = await store.read();
  assert.deepEqual(found.filter((i) => i.decision).map((i) => i.key), ["adr:20261106-163402"]);
  assert.notEqual(store.decisions, "");
});

test("a decided ledger row offers Promote to ADR, and a promoted one links its ADR (P33)", () => {
  const [open, decided, promoted, older] = parseDecisions({
    decisions: [
      { id: 1, status: "open", text: "Colour", rec: "teal", answer: "" },
      { id: 2, status: "decided", text: "Where cards go", rec: "panel", answer: "in the panel" },
      { id: 3, status: "promoted", text: "Fork", rec: "", answer: "fork it", adr: "20261106-163402" },
      // Promoted before `promoted` was a status.
      { id: 4, status: "decided", text: "Old", rec: "", answer: "x", adr: "20261106-163402" },
    ],
  });
  assert.deepEqual([open.status, decided.status, promoted.status, older.status], ["open", "decided", "promoted", "promoted"]);
  assert.doesNotMatch(decisionCard(open), /data-action="promote"/);
  assert.match(decisionCard(decided), /<button type="button" data-action="promote" data-id="2">Promote to ADR<\/button>/);
  assert.match(decisionCard(decided), /<p class="agreed">.*data-action="change"/s);
  const item = read("docs/decisions/20261106-163402-side-discussions-fork.md", FORK);
  const card = decisionCard(promoted, (key) => (key === item?.key ? item : undefined));
  assert.doesNotMatch(card, /data-action="(promote|change)"|<textarea/);
  assert.match(card, /<span class="badge promoted">promoted<\/span><\/div>/);
  assert.match(card, /Promoted to<\/span> <button[^>]*data-action="open-file" data-path="\/p\/docs\/decisions\/20261106-163402-side-discussions-fork.md"[^>]*>ADR 20261106-163402<\/button>: Side discussions fork the main session/);
  // Before the page has read the file: still a link, by id.
  assert.match(decisionCard(promoted), /Promoted to<\/span> <button type="button" class="file-link" data-action="open-file" data-path="docs\/decisions\/20261106-163402">ADR 20261106-163402<\/button><\/p>/);
});

test("a link to an ADR by id alone opens its file", () => {
  const folder = join(mkdtempSync(join(tmpdir(), "hitm-")), "docs", "decisions");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "20261106-163402-side-discussions-fork.md"), FORK);
  writeFileSync(join(folder, "20261106-1634021-not-it.md"), "");
  assert.equal(adrFile(join(folder, "20261106-163402")), join(folder, "20261106-163402-side-discussions-fork.md"));
  assert.equal(adrFile(join(folder, "20261231-000000")), undefined);
  assert.equal(adrFile(join(folder, "README")), undefined);
});

// P36: decisions cited in code and commit messages.

test("in code, a decision is cited anywhere, comments and strings alike, and nothing else is a reference", () => {
  const index = new DocumentIndex(items);
  const code = [
    "// Forks, per ADR 20261106-163402; see `ADR 20261101-090000`.",
    'const why = "[[adr:20261106-163402]]"; // PLT-123 src/x.ts DESIGN.md#outline',
    "# ADR 20990101-000000, adr 20261106-163402, XADR 20261106-163402, [[adr:20990101-000000]]",
  ].join("\r\n");
  assert.deepEqual(
    citedDecisions(code, index).map((r) => `${r.line}:${r.start}:${code.split("\r\n")[r.line].slice(r.start, r.end)}=${r.ref.label}${r.ref.missing ? "!" : ""}`),
    [
      "0:14:ADR 20261106-163402=ADR 20261106-163402",
      "0:40:ADR 20261101-090000=ADR 20261101-090000",
      "1:13:[[adr:20261106-163402]]=Side discussions fork the main session",
      "2:66:[[adr:20990101-000000]]=adr:20990101-000000!",
    ],
  );
});

test("the commit message box's repository comes from its URI, encoded once or twice", () => {
  assert.equal(scmInputFolder("vscode-scm:git/scm0/input?rootUri=file%3A%2F%2F%2FUsers%2Fme%2Fp"), "/Users/me/p");
  assert.equal(scmInputFolder("vscode-scm:git/scm0/input?rootUri%3Dx&rootUri=file%253A%252F%252F%252Fp%2520q"), "/p q");
  assert.equal(scmInputFolder("vscode-scm:git/scm0/input"), undefined);
  assert.equal(scmInputFolder("file:///p/COMMIT_EDITMSG"), undefined);
});
