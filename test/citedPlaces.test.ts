import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DocumentIndex, parseMarkdown } from "../src/core/documents.ts";
import { issueContext } from "../src/core/issues.ts";
import { citedPlaces, DocumentReferences, type FoundRef, type IndexedPlace } from "../src/core/markup.ts";
import type { MarkupSettings } from "../src/core/types.ts";

// The cases the references provider's own tests run too (P103): what the provider
// records of a text, and what the editor keeps of it, read from the text as the
// panel's rules read it and judged from the places the provider recorded. The two
// must agree, so the index says where an item is cited as the panel would link it.

interface Context {
  files: Record<string, string>;
  remote: string | null;
  gitlabHosts: string[];
  ticketPrefixes: string[];
  recorded: string[];
}

interface Case {
  name: string;
  kind: "markdown" | "comment" | "message";
  path: string | null;
  context?: Partial<Context>;
  text: string;
  places: IndexedPlace[];
  refs: string[];
}

const file = new URL("../tools/places/scripts/references_cases.json", import.meta.url);
const { context, cases } = JSON.parse(readFileSync(file, "utf8")) as { context: Context; cases: Case[] };

/** A reference as the cases write it: `line:column text=kind:key`, ! for a missing item. */
const written = (r: FoundRef, text: string) => `${r.line + 1}:${r.start} ${text}=${r.ref.kind}:${r.ref.key}${r.ref.missing ? "!" : ""}`;

/** What P103 records: the kinds a document reference or a ticket is, not paths or files. */
const recorded = (r: FoundRef) => r.ref.kind === "document" || r.ref.kind === "ticket";

for (const c of cases) {
  const ctx = { ...context, ...c.context };
  const items = Object.entries(ctx.files).flatMap(([name, text]) => parseMarkdown(name, `/p/${name}`, text));
  const settings: MarkupSettings = {
    ticketUrl: "",
    ticketPrefixes: ctx.ticketPrefixes,
    issues: issueContext(ctx.remote ?? undefined, ctx.gitlabHosts),
    recorded: new Set(ctx.recorded),
  };

  test(`${c.name}: as the panel's rules read the text`, () => {
    const lines = c.text.split("\n");
    const refs = new DocumentReferences(items, settings, c.kind === "message").find(c.text);
    assert.deepEqual(refs.filter(recorded).map((r) => written(r, lines[r.line].slice(r.start, r.end))), c.refs);
  });

  test(`${c.name}: as judged from the provider's places`, () => {
    const refs = citedPlaces(c.places, new DocumentIndex(items), settings);
    assert.deepEqual(refs.map((r) => written(r, c.places.find((p) => p[0] === r.line + 1 && p[1] === r.start)![2])), c.refs);
  });
}
