import { test } from "node:test";
import assert from "node:assert/strict";
import { FileResolver } from "../src/core/files.ts";

// Runs against this repository, whose layout the assertions name.
const resolver = new FileResolver(new URL("..", import.meta.url).pathname);

test("names resolve to files that exist, and nothing else", async () => {
  const found = await resolver.resolveAll([
    "package.json",
    "src/core/markup.ts",
    "markup.ts",
    "core/markup.ts",
    "no-such-file.txt",
    "vscode.window",
    ".gitignore",
  ]);
  assert.deepEqual(found, {
    "package.json": "package.json",
    "src/core/markup.ts": "src/core/markup.ts",
    "markup.ts": "src/core/markup.ts",
    "core/markup.ts": "src/core/markup.ts",
    "no-such-file.txt": null,
    "vscode.window": null,
    ".gitignore": ".gitignore",
  });
});
