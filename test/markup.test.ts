import { test } from "node:test";
import assert from "node:assert/strict";
import { createMarkup, findTickets, missingSelector, recordOnlyKeys } from "../src/core/markup.ts";
import type { Snapshot } from "../src/core/types.ts";

const snapshot: Snapshot = {
  sessionId: "s1",
  project: "/p",
  terms: [
    { id: 1, status: "settled", idea: "card", rec: "hover card", term: "hover card", words: ["pop-up", "hover card"] },
    { id: 4, status: "open", idea: "panel", rec: "conversation panel", term: "", words: ["conversation page"] },
    { id: 5, status: "settled", idea: "sets", rec: "feature set", term: "feature set", words: ["набор* фич*"] },
  ],
  decisions: [{ id: 3, status: "open", text: "Track terms in git", rec: "Yes", answer: "" }],
};

const markup = createMarkup({ ticketUrl: "https://jira/browse/{key}", ticketPrefixes: [] });
const render = (text: string) => markup.render(text, snapshot);
const renderUser = (text: string) => markup.render(text, snapshot, { spelling: true });

test("wiki references to terms and decisions", () => {
  const html = render("See [[T1]] and [[D3]] and [[#3]].");
  assert.match(html, /class="ref ref-term" data-kind="term" data-key="T1"/);
  assert.equal(html.match(/data-key="D3"/g)?.length, 2);
});

test("wiki references to messages and side discussions", () => {
  assert.match(render("As you said in [[M12]]."), /class="ref ref-message" data-kind="message" data-key="M12"[^>]*>M12</);
  assert.match(render("See [[S2]]."), /class="ref ref-side" data-kind="side" data-key="S2"[^>]*>S2</);
});

test("numbers in wiki references are read as numbers", () => {
  // ADR 20261218-170606: message 3 of side discussion S1 is a message reference.
  assert.match(render("See [[S1.M3]]."), /class="ref ref-message" data-kind="message" data-key="S1\.M3"[^>]*>S1\.M3</);
  assert.match(render("[[s01.m03]]"), /data-key="S1\.M3"[^>]*>S1\.M3</);
  assert.match(render("[[M07]] [[d003]] [[S02]]"), /data-key="M7"[^>]*>M7<.*data-key="D3"[^>]*>D3<.*data-key="S2"[^>]*>S2</);
  assert.match(render("[[T01]]"), /data-key="T1"[^>]*>hover card</);
});

test("missing references: anything not known, by kind, plus unknown names and missing tickets", () => {
  const selector = missingSelector(
    { term: ["T1"], decision: [], message: ["M1", "M2"] },
    ["PLT-9"],
  );
  assert.equal(
    selector,
    [
      ".ref-unknown",
      ".ref-missing",
      '.ref-term:not([data-key="T1"])',
      ".ref-decision",
      '.ref-message:not([data-key="M1"], [data-key="M2"])',
      '.ref-ticket:not(.ref-bare):is([data-key="PLT-9"])',
    ].join(",\n"),
  );
  // A kind left out is not checked.
  assert.doesNotMatch(selector, /ref-side/);
  assert.equal(missingSelector({}), ".ref-unknown,\n.ref-missing");
});

test("a wiki reference by term name resolves to its entry", () => {
  assert.match(render("[[Hover Card]]"), /data-kind="term" data-key="T1"/);
  assert.match(render("[[conversation panel]]"), /data-key="T4"/);
  assert.match(render("[[nothing]]"), /data-kind="unknown"/);
});

test("ticket keys, with a link when a URL is set", () => {
  const html = render("Fix PLT-123 now, not UTF-8 or abc-12.");
  assert.match(html, /data-key="PLT-123" data-url="https:\/\/jira\/browse\/PLT-123"/);
  assert.doesNotMatch(html, /UTF-8<\/span>/);
  assert.doesNotMatch(html, /abc-12<\/span>/);
});

test("with prefixes listed, a key with a record is a ticket too, in the panel and when cited", () => {
  const settings = { ticketUrl: "", ticketPrefixes: ["PLT"], recorded: new Set(["INFRA-12"]) };
  const html = createMarkup(settings).render("PLT-1 blocks INFRA-12, not INFRA-13.", snapshot);
  assert.match(html, /data-key="PLT-1"/);
  assert.match(html, /data-key="INFRA-12"/);
  assert.doesNotMatch(html, /data-key="INFRA-13"/);
  assert.deepEqual(findTickets("PLT-1 blocks INFRA-12, not INFRA-13.", settings), ["PLT-1", "INFRA-12"]);
  // The panel draws again only when such a key comes or goes.
  assert.deepEqual(recordOnlyKeys(["PLT-1", "INFRA-12", "github.com/o/r#7"], settings), ["INFRA-12"]);
  assert.deepEqual(recordOnlyKeys(["PLT-1", "INFRA-12"], { ticketUrl: "", ticketPrefixes: [] }), []);
});

test("path:line in prose and in inline code", () => {
  const html = render("At src/core/markup.ts:12 and `test/a.test.ts:3` and `src/x.ts`, not `npm test`.");
  assert.match(html, /data-key="src\/core\/markup.ts" data-line="12"/);
  assert.match(html, /data-key="test\/a.test.ts" data-line="3"[^>]*><code>/);
  assert.match(html, /class="maybe-file" data-key="src\/x.ts"><code>/);
  assert.match(html, /<code>npm test<\/code>/);
});

test("bare file names become candidates for the extension to check", () => {
  const html = render("Created scratch.txt and `notes.md`; see README.md.");
  assert.match(html, /class="maybe-file" data-key="scratch.txt">scratch.txt</);
  assert.match(html, /class="maybe-file" data-key="notes.md"><code>notes.md<\/code>/);
  assert.match(html, /data-key="README.md">README.md<\/span>\./);
  assert.doesNotMatch(html, /data-key="Created/);
});

test("@path mentions keep the @ in the text and are looked up without it, quotes too", () => {
  const html = render('Read @src/panel.ts, @README.md and @"docs/my notes.md"; mail me@example.com.');
  assert.match(html, /class="maybe-file" data-key="src\/panel.ts">@src\/panel.ts<\/span>,/);
  assert.match(html, /data-key="README.md">@README.md</);
  assert.match(html, /data-key="docs\/my notes.md">@&#34;docs\/my notes.md&#34;</);
  assert.doesNotMatch(html, /data-key="@/);
});

test("@ mentions of folders are candidates too, with or without the slash, a full stop left out", () => {
  const html = render("See @src/core/ and @webview. Ask @alice.");
  assert.match(html, /data-key="src\/core\/">@src\/core\/</);
  assert.match(html, /data-key="webview">@webview<\/span>\./);
  // The extension finds no such folder, so @alice stays text.
  assert.match(html, /data-key="alice">@alice<\/span>\./);
});

test("dotfiles are file candidates, without a trailing full stop", () => {
  const html = render("Add it to `.gitignore` or .env.local, and see ./.claude/terms.json and .gitignore.");
  assert.match(html, /class="maybe-file" data-key=".gitignore"><code>.gitignore<\/code>/);
  assert.match(html, /data-key=".env.local">.env.local</);
  assert.match(html, /data-key=".\/.claude\/terms.json">/);
  assert.match(html, /data-key=".gitignore">.gitignore<\/span>\./);
});

test("settled terms and retired words in the user's plain text", () => {
  const html = renderUser("A Hover  card replaces the pop-up; наборы фич too.");
  assert.match(html, /data-kind="term" data-key="T1"[^>]*>Hover  card</);
  assert.match(html, /data-kind="retired" data-key="T1"[^>]*>pop-up</);
  assert.match(html, /data-kind="retired" data-key="T5"[^>]*>наборы фич</);
});

test("a cited open entry is marked as open, as its words are", () => {
  const html = markup.render("See [[T4]], [[conversation panel]] and T4.", snapshot, { plain: true });
  assert.equal(html.match(/class="ref ref-term ref-open" data-kind="term" data-key="T4"/g)?.length, 3);
  assert.doesNotMatch(render("See [[T1]]."), /ref-open/);
});

test("an open entry's words are marked too, as open", () => {
  assert.match(renderUser("The conversation page shows it."), /class="ref ref-term ref-open" data-kind="term" data-key="T4"[^>]*>conversation page</);
});

test("near matches in the user's messages are hints: a retired word inflected, any word misspelt", () => {
  const html = markup.render("Two pop-ups in the convresation page; hover cards are fine.", snapshot, { spelling: true, hints: true });
  assert.match(html, /class="ref ref-hint" data-kind="hint" data-key="T1" data-word="pop-up" data-near="inflection"[^>]*>pop-ups</);
  assert.match(html, /data-kind="hint" data-key="T4" data-word="conversation page" data-near="typo"[^>]*>convresation page</);
  // An inflected term is how the word is used: no hint, but the term's card.
  assert.match(html, /; <span [^>]*data-kind="term" data-key="T1"[^>]*>hover cards<\/span> are fine/);
  assert.doesNotMatch(html, /data-kind="hint"[^>]*>hover cards/);
});

test("replies read by spelling give inflected terms and open words their card, with no hints", () => {
  const html = markup.render("Hover cards and conversation pages, two pop-ups.", snapshot, { spelling: true, plain: true });
  assert.match(html, /data-kind="term" data-key="T1"[^>]*>Hover cards</);
  assert.match(html, /class="ref ref-term ref-open" data-kind="term" data-key="T4"[^>]*>conversation pages</);
  assert.doesNotMatch(html, /ref-hint|>pop-ups</);
});

test("no hints in Claude's replies, CLI sessions' included, and none without asking", () => {
  const text = "Two pop-ups.";
  assert.doesNotMatch(render(text), /data-kind/);
  assert.doesNotMatch(markup.render(text, snapshot, { spelling: true, plain: true }), /ref-hint/);
  assert.doesNotMatch(renderUser(text), /ref-hint/);
});

test("words in a > quote and in inline code are not found by spelling, as the terms server skips them", () => {
  const html = markup.render("> the pop-up, two pop-ups, `pop-up`\n\nmy pop-up, `pop-up`", snapshot, { hints: true });
  assert.equal(html.match(/data-kind="retired"/g)?.length, 1);
  assert.doesNotMatch(html, /ref-hint/);
  assert.match(html, /my <span [^>]*data-kind="retired"[^>]*>pop-up<\/span>, <code>pop-up<\/code>/);
});

test("replies are read by spelling as the editor reads documents, and cited terms are marked too", () => {
  const html = render("A hover card replaces the pop-up; see [[T1]] and [[feature set]].");
  assert.match(html, /^<p>A <span [^>]*data-kind="term" data-key="T1"[^>]*>hover card<\/span> replaces the <span [^>]*data-kind="retired"/);
  assert.match(html, /data-kind="term" data-key="T5"[^>]*>feature set</);
  assert.doesNotMatch(markup.render("A hover card.", snapshot, { spelling: false }), /data-kind/);
});

test("[[T1]] shows the term's name; a number with no entry stays a number", () => {
  assert.match(render("See [[T1]] and [[T4]]."), /data-key="T1"[^>]*>hover card<[^]*data-key="T4"[^>]*>conversation panel</);
  assert.match(render("[[T99]]"), /data-key="T99"[^>]*>T99</);
});

test("a term's name right before its [[T1]] is marked, and the number dropped", () => {
  assert.match(render("A Hover card [[T1]] shows."), /^<p>A <span [^>]*data-key="T1"[^>]*>Hover card<\/span> shows/);
  assert.match(render("a diagram [[T1]]"), /a diagram <span [^>]*>hover card</);
  assert.match(render("an open conversation panel [[T4]]"), /open <span [^>]*>conversation panel<\/span>/);
});

test("words in links and fences stay as they are", () => {
  const html = renderUser("Say [pop-up](https://x.y), and\n\n```text\npop-up [[T1]]\n```");
  assert.doesNotMatch(html, /ref-retired/);
  assert.doesNotMatch(html, /ref-term/);
});

test("tagged fences go to the highlighter; untagged ones and refusals stay plain", () => {
  const asked: string[] = [];
  const coloured = createMarkup({ ticketUrl: "", ticketPrefixes: [] }, (code, lang) => {
    asked.push(lang);
    return lang === "ts" ? `<span style="color:red">${code}</span>` : "";
  });
  assert.match(coloured.render("```ts\nconst a\n```", snapshot), /<pre><code class="language-ts"><span style="color:red">const a\n<\/span>/);
  assert.match(coloured.render("```nosuchlang\n<b>\n```", snapshot), /<code class="language-nosuchlang">&lt;b&gt;/);
  assert.match(coloured.render("```\n<b>\n```", snapshot), /<pre><code>&lt;b&gt;/);
  assert.deepEqual(asked, ["ts", "nosuchlang"]);
});

test("mermaid fences become diagram placeholders, and HTML is escaped", () => {
  const html = render("```mermaid\ngraph LR; A-->B\n```\n\n<script>x</script>");
  assert.match(html, /<div class="mermaid" data-src="graph LR; A--&#62;B\n">/);
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /data-draw|data-refs/);
});

test("references in a diagram's labels are resolved as in text; the source stays as written for copying", () => {
  const html = render('```mermaid\nflowchart LR\n  A["[[T1]]"] --> B["[[nothing]]"] --> C[[Load]]\n```');
  const attr = (name: string) => asText(new RegExp(`${name}="([^"]*)"`).exec(html)![1]);
  assert.equal(attr("data-src"), 'flowchart LR\n  A["[[T1]]"] --> B["[[nothing]]"] --> C[[Load]]\n');
  assert.equal(attr("data-draw").replace(/[\u2061-\u2064]/g, ""), 'flowchart LR\n  A["hover card"] --> B["nothing"] --> C[[Load]]\n');
  const refs = JSON.parse(attr("data-refs")) as Array<Record<string, string>>;
  assert.deepEqual(
    refs.map((r) => [r.class, r["data-kind"], r["data-key"]]),
    [["ref ref-term", "term", "T1"], ["ref ref-unknown", "unknown", "nothing"]],
  );
});

test("text written without the markup instructions is read for plain forms of items that exist", () => {
  const html = markup.render("Settle dec 3, D3 and /dec 3; see T1 and the hover card. Not dec 9, D7, T2, d3 or t1.", snapshot, { spelling: true, plain: true });
  assert.equal(html.match(/data-kind="decision" data-key="D3"/g)?.length, 3);
  assert.match(html, /data-kind="term" data-key="T1"[^>]*>T1</);
  assert.match(html, /data-kind="term" data-key="T1"[^>]*>hover card</);
  for (const missing of ["D9", "D7", "T2"]) assert.doesNotMatch(html, new RegExp(`data-key="${missing}"`));
  assert.doesNotMatch(render("Settle dec 3 and D3; see T1."), /data-kind/);
});

const asText = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

test("the composer's marks keep every character where it was typed, brackets too", () => {
  const typed = 'Per [[hover card]] and [[D3]], fix PLT-12 in @src/panel.ts\n\n- not *markdown* <b>here</b> & @"a b.md"\n';
  const html = markup.marks(typed, snapshot);
  assert.equal(asText(html), typed);
  assert.match(html, /data-key="T1"[^>]*>\[\[hover card\]\]</);
  assert.match(html, /data-key="D3"[^>]*>\[\[D3\]\]</);
  assert.match(html, /class="maybe-file" data-key="src\/panel.ts">@src\/panel.ts</);
  assert.doesNotMatch(html, /<em>|<li>|<p>/);
});

test("the composer's marks do not find terms by spelling", () => {
  assert.doesNotMatch(markup.marks("a hover card here", snapshot), /ref-term/);
});

// --- document references ---------------------------------------------------------

const docSnapshot: Snapshot = {
  ...snapshot,
  documents: [
    { key: "P13", file: "PLAN.md", path: "/p/PLAN.md", line: 22, text: "Outline", done: true },
    { key: "DESIGN.md#outline", file: "DESIGN.md", path: "/p/DESIGN.md", line: 349, text: "Outline" },
  ],
};
const renderDoc = (text: string) => markup.render(text, docSnapshot);

test("an item written plainly is linked only where a file defines it, and only in capitals", () => {
  assert.match(renderDoc("Built in P13."), /class="ref ref-document" data-kind="document" data-key="P13"[^>]*>P13</);
  assert.doesNotMatch(renderDoc("Priority P1 and P99."), /ref-document/);
  assert.doesNotMatch(renderDoc("p13 and AP13 and P13a"), /ref-document/);
  // With no file defining P items, P13 is plain text.
  assert.doesNotMatch(render("Built in P13."), /ref-document/);
});

test("an item in brackets is a reference even when missing, marked as missing", () => {
  assert.match(renderDoc("[[p013]]"), /class="ref ref-document" data-kind="document" data-key="P13"[^>]*>P13</);
  assert.match(renderDoc("[[P99]]"), /class="ref ref-document ref-missing" data-kind="document" data-key="P99"/);
  // No file defines Q items, so [[Q1]] names nothing.
  assert.match(renderDoc("[[Q1]]"), /data-kind="unknown"/);
});

test("a heading in brackets: by file name or path, anchor or text, shown as the heading", () => {
  assert.match(renderDoc("See [[DESIGN#outline]]."), /data-key="DESIGN.md#outline"[^>]*>Outline</);
  assert.match(renderDoc("See [[DESIGN.md#Outline]]."), /data-key="DESIGN.md#outline"/);
  assert.match(renderDoc("See [[DESIGN#nothing here]]."), /ref-missing" data-kind="document" data-key="DESIGN.md#nothing-here"[^>]*>DESIGN#nothing here</);
  assert.match(renderDoc("See [[gone.md#x]]."), /ref-missing" data-kind="document" data-key="gone.md#x"/);
});

test("a path with an anchor: a heading of a project file, else a file link", () => {
  assert.match(renderDoc("In DESIGN.md#outline."), /data-key="DESIGN.md#outline"[^>]*>DESIGN.md#outline</);
  assert.match(renderDoc("In DESIGN.md#nothing."), /ref-missing" data-kind="document" data-key="DESIGN.md#nothing"/);
  assert.match(renderDoc("In README.md#setup."), /class="maybe-file" data-key="README.md">README.md#setup</);
  assert.match(renderDoc("In `DESIGN.md#outline`."), /data-key="DESIGN.md#outline"[^>]*><code>DESIGN.md#outline<\/code>/);
});

test("a Markdown link to a heading becomes a reference around its text", () => {
  const html = renderDoc("([outline](DESIGN.md#outline)) and [site](https://example.com/DESIGN.md#outline)");
  assert.match(html, /<span class="ref ref-document" data-kind="document" data-key="DESIGN.md#outline" tabindex="0">outline<\/span>/);
  assert.match(html, /<a href="https:\/\/example.com\/DESIGN.md#outline">site<\/a>/);
  assert.match(render("[outline](DESIGN.md#outline)"), /<a href="DESIGN.md#outline">/);
});

test("the composer marks items as typed", () => {
  assert.match(markup.marks("about P13 and P99", docSnapshot), /data-key="P13"[^>]*>P13<\/span> and P99$/);
});
