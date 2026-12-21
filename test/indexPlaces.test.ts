import { test } from "node:test";
import assert from "node:assert/strict";
import { DocumentIndex, parseMarkdown } from "../src/core/documents.ts";
import {
  citedPlace,
  citedView,
  codeLensTitle,
  filePlaces,
  goneCitations,
  isMarkdownPath,
  messageAt,
  namesKey,
  panelKey,
  parseViewUri,
  readPlacesIndex,
  talkPlaces,
  utf16Column,
  viewPlace,
  viewUri,
} from "../src/core/indexPlaces.ts";
import type { Citation } from "../src/core/tickets.ts";

const OLD = "aaaa1111-0000-0000-0000-000000000000";
const NEW = "bbbb2222-0000-0000-0000-000000000000";

// An index as `places index` writes it: places in files are [line, column, text, key, flags…],
// in conversations [message id, number, who, offset, line, column, text, key, flags…].
const index = readPlacesIndex(
  JSON.stringify({
    version: 1,
    files: {
      "src/a.ts": { places: { references: { key: "", hits: [[3, 5, "ADR 20261221-084953", "adr:20261221-084953", "plain"]] } } },
      "DESIGN.md": {
        places: {
          references: { key: "", hits: [[9, 2, "ADR 20261221-084953", "adr:20261221-084953", "plain"], [4, 0, "DESIGN#outline", "DESIGN#outline"]] },
          terms: { key: "", hits: [[1, 0, "pop-up", "pop-up"]] },
        },
      },
    },
    transcripts: { folder: "/t" },
    sessions: {
      [NEW]: { time: "2026-12-21T10:00:00Z", places: { references: [["m3", 2, "assistant", 900, 1, 4, "FS-1", "FS-1"]] } },
      [OLD]: { time: "2026-12-01T10:00:00Z", places: { references: [["m1", 1, "user", 0, 2, 0, "FS-1", "FS-1"], ["m2", 1, "assistant", 40, 1, 0, "P7", "P7", "plain"]] } },
    },
  }),
);

test("places in files are read by key, path then line, lines from 0", () => {
  const adr = filePlaces(index, "references", (k) => k === "adr:20261221-084953");
  assert.deepEqual(
    adr.map((p) => [p.path, p.line, p.column]),
    [["DESIGN.md", 8, 2], ["src/a.ts", 2, 5]],
  );
  assert.deepEqual(filePlaces(index, "terms", (k) => k === "pop-up").map((p) => p.path), ["DESIGN.md"]);
  // ADR 20261221-084953: the lens counts places in code, which is what is not Markdown.
  assert.deepEqual(adr.filter((p) => !isMarkdownPath(p.path)).map((p) => p.path), ["src/a.ts"]);
  assert.equal(codeLensTitle(1), "1 place in code");
  assert.equal(codeLensTitle(3), "3 places in code");
});

test("places in conversations come sessions oldest first, each place in the order it was said", () => {
  const found = talkPlaces(index, "references", (k) => k === "FS-1");
  assert.deepEqual(
    found.map((p) => [p.session, p.message, p.line, p.column]),
    [[OLD, "m1", 2, 0], [NEW, "m3", 1, 4]],
  );
  assert.deepEqual(readPlacesIndex("not json"), undefined);
  assert.deepEqual(talkPlaces(undefined, "references", () => true), []);
});

test("an index key is judged as the panel knows it: a heading's file resolved, the rest as recorded", () => {
  const docs = new DocumentIndex([...parseMarkdown("DESIGN.md", "/p/DESIGN.md", "# Design\n\n## Outline\n\nText.\n"), ...parseMarkdown("PLAN.md", "/p/PLAN.md", "- [ ] P7: seven\n")]);
  assert.equal(panelKey(docs, "DESIGN#outline"), "DESIGN.md#outline");
  assert.equal(panelKey(docs, "DESIGN.md#Outline"), "DESIGN.md#outline");
  assert.equal(panelKey(docs, "P7"), "P7");
  assert.equal(panelKey(docs, "github.com/o/r#12"), "github.com/o/r#12");
  const outline = namesKey(docs, "DESIGN.md#outline");
  assert.ok(outline("DESIGN#outline") && outline("DESIGN.md#outline") && !outline("P7"));
});

test("a column in characters becomes one in UTF-16 units", () => {
  assert.equal(utf16Column("plain text", 6), 6);
  // An emoji is one character to Python and two units to an editor.
  assert.equal(utf16Column("😀 FS-1", 2), 3);
});

test("a view's URI keeps its address whatever encoding it goes through, and is named by the session", () => {
  const a = { root: "/Users/x y/p&q", session: OLD, cited: "FS-1" };
  const uri = viewUri(a);
  assert.match(uri, /^hitm-transcript:\/Conversations\/aaaa1111\.md\?[A-Za-z0-9_-]+$/);
  assert.deepEqual(parseViewUri(uri), a);
  assert.deepEqual(parseViewUri(viewUri({ root: "/p", session: NEW })), { root: "/p", session: NEW });
  assert.equal(parseViewUri("file:///p/a.md"), undefined);
  assert.equal(parseViewUri("hitm-transcript:/Conversations/x.md?garbage"), undefined);
});

test("a place in a conversation lands on its message's line in the view, and a line finds its message", () => {
  // As `places view` writes it: a heading, a blank, the message's lines, a blank.
  const text = ["# Session aaaa1111", "", "## M1 (you)", "", "first", "😀 then FS-1", "", "## M1 (Claude)", "", "P7 it is", ""].join("\n");
  const view = { text, messages: [["m1", 4], ["m2", 9]] as Array<[string, number]> };
  const lines = text.split("\n");
  assert.deepEqual(viewPlace(view, lines, { message: "m1", line: 2, column: 7, matched: "FS-1" }), { line: 5, start: 8, end: 12 });
  assert.equal(viewPlace(view, lines, { message: "gone", line: 1, column: 0, matched: "x" }), undefined);
  assert.equal(messageAt(view, 0), undefined);
  assert.equal(messageAt(view, 2), "m1");
  assert.equal(messageAt(view, 6), "m1");
  assert.equal(messageAt(view, 7), "m2");
  assert.equal(messageAt(view, 9), "m2");
});

test("a ticket's citations in sessions whose transcripts are gone are shown by their quotes", () => {
  const gone = "cccc3333-0000-0000-0000-000000000000";
  const cited: Citation[] = [
    { at: "2026-11-01T10:00:00Z", session: OLD, entry: "m1", n: 1, quote: "about FS-1" },
    { at: "2026-11-02T10:00:00Z", session: gone, entry: "e1", n: 4, quote: "…so FS-1 waits" },
    { at: "2026-11-02T11:00:00Z", session: gone, entry: "e2", side: 1, n: 2, quote: "FS-1 again" },
  ];
  assert.deepEqual(goneCitations(index, cited).map((c) => c.entry), ["e1", "e2"]);
  const view = citedView(gone, "FS-1", cited);
  const lines = view.text.split("\n");
  assert.equal(lines[0], "# Session cccc3333");
  assert.ok(lines.includes("## M4 (quoted)") && lines.includes("## S1.M2 (quoted)"));
  assert.deepEqual(citedPlace(view, lines, cited[1], "FS-1"), { line: view.messages[0][1], start: 4, end: 8 });
  assert.equal(messageAt(view, view.messages[1][1]), "e2");
});
