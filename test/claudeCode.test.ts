import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { findClaude, incompatibility, parseVersion } from "../src/core/claudeCode.ts";

test("claude --version is read as its version number", () => {
  assert.equal(parseVersion("2.1.318 (Claude Code)\n"), "2.1.318");
  assert.equal(parseVersion("command not found"), undefined);
});

test("the installed Claude Code serves the SDK when it is as new or newer, in the same major version", () => {
  assert.equal(incompatibility("2.1.318", "2.1.318"), undefined);
  assert.equal(incompatibility("2.1.400", "2.1.318"), undefined);
  assert.equal(incompatibility("2.2.0", "2.1.318"), undefined);
  assert.match(incompatibility("2.1.300", "2.1.318")!, /needs 2\.1\.318 or later: run `claude update`/);
  assert.match(incompatibility("2.0.999", "2.1.318")!, /needs 2\.1\.318 or later/);
  assert.match(incompatibility("3.0.0", "2.1.318")!, /works with Claude Code 2\.x/);
  assert.match(incompatibility("1.9.0", "2.1.318")!, /works with Claude Code 2\.x/);
});

test("the setting names the claude to run; without it, the first executable claude on PATH", () => {
  const empty = mkdtempSync(join(tmpdir(), "hitm-path-"));
  const bin = mkdtempSync(join(tmpdir(), "hitm-path-"));
  writeFileSync(join(bin, "claude"), "#!/bin/sh\necho 2.1.318\n");
  chmodSync(join(bin, "claude"), 0o755);
  assert.equal(findClaude("/opt/claude", [empty, bin].join(delimiter)), "/opt/claude");
  assert.equal(findClaude(undefined, [empty, bin].join(delimiter)), join(bin, "claude"));
});
