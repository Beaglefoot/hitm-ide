import { test } from "node:test";
import assert from "node:assert/strict";
import { conflictMarks, indexPath, NO_GLOSSARY, parseGlossary } from "../src/core/termIndex.ts";

test("the index sits beside the term list", () => {
  assert.equal(indexPath("/p/.claude/terms.json"), "/p/.claude/hitm/index.json");
});

const KEEP_MINE = { take: "terms", does: "keep terms.json's version" };
const KEEP_THEIRS = { take: "glossary", does: "keep GLOSSARY.md's version" };
const REMOVE = { take: "terms", does: "remove 'pop-up' from GLOSSARY.md" };

test("the glossary's conflicts are read from the index, with the choices the tool offers", () => {
  const index = {
    version: 1,
    files: {},
    providers: { terms: { version: 1, key: "k", state: { glossary: {
      path: "GLOSSARY.md",
      problem: "",
      stamp: ["a", "b"],
      conflicts: [
        { term: "hover card", why: "both changed it", terms: "Mine.", glossary: "Theirs.", line: 3, choices: [KEEP_MINE, KEEP_THEIRS] },
        { term: "pop-up", why: "retired", terms: "a retired word", glossary: "A card.", line: 9, choices: [REMOVE, { take: "both" }] },
      ],
    } } } },
  };
  assert.deepEqual(parseGlossary(JSON.stringify(index)), {
    path: "GLOSSARY.md",
    problem: "",
    conflicts: [
      { term: "hover card", why: "both changed it", terms: "Mine.", glossary: "Theirs.", line: 3, choices: [KEEP_MINE, KEEP_THEIRS] },
      { term: "pop-up", why: "retired", terms: "a retired word", glossary: "A card.", line: 9, choices: [REMOVE] },
    ],
  });
});

test("an index without a glossary sync, or a broken one, has no conflicts", () => {
  assert.deepEqual(parseGlossary(JSON.stringify({ version: 1, files: {}, providers: { terms: { state: { glossary: {} } } } })), { path: "", problem: "", conflicts: [] });
  assert.deepEqual(parseGlossary("{"), NO_GLOSSARY);
  assert.deepEqual(parseGlossary("null"), NO_GLOSSARY);
});

test("each conflict is marked on the line its entry starts, with its choices as fixes", () => {
  const state = parseGlossary(JSON.stringify({ providers: { terms: { state: { glossary: {
    path: "GLOSSARY.md", problem: "",
    conflicts: [
      { term: "hover card", why: "both changed it", terms: "Mine.", glossary: "Theirs.", line: 3, choices: [KEEP_MINE] },
      { term: "lens", why: "GLOSSARY.md no longer has it", terms: "A way.", glossary: "(none)", line: 0, choices: [] },
    ],
  } } } } }));
  const text = "# Glossary\n\n## hover card\n\nTheirs.\n";
  assert.deepEqual(conflictMarks(state, text), [
    {
      line: 2, end: 13, term: "hover card",
      message: "Conflict on 'hover card': both changed it.\nterms.json: Mine.\nGLOSSARY.md: Theirs.",
      choices: [{ take: "terms", does: "Keep terms.json's version" }],
    },
    { line: 0, end: 10, term: "lens", message: "Conflict on 'lens': GLOSSARY.md no longer has it.\nterms.json: A way.\nGLOSSARY.md: (none)", choices: [] },
  ]);
});

test("a glossary sync that could not run is marked on the first line", () => {
  const state = { path: "GLOSSARY.md", problem: "GLOSSARY.md does not fit the glossary settings", conflicts: [] };
  assert.deepEqual(conflictMarks(state, "# Glossary\n"), [
    { line: 0, end: 10, term: "", message: "Glossary sync could not run: GLOSSARY.md does not fit the glossary settings", choices: [] },
  ]);
});
