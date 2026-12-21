import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  archivedOnly,
  archiveDir,
  originSessions,
  restoreTranscript,
  sessionInfo,
  sessionMessages,
  syncArchive,
  transcriptFile,
  transcriptsDir,
  type OriginSources,
} from "../src/core/originArchive.ts";

const A = "aaaaaaaa-1111-4111-8111-111111111111";
const B = "bbbbbbbb-2222-4222-8222-222222222222";
const C = "cccccccc-3333-4333-8333-333333333333";
const D = "dddddddd-4444-4444-8444-444444444444";
const E = "eeeeeeee-5555-4555-8555-555555555555";
const F = "ffffffff-6666-4666-8666-666666666666";
const G = "99999999-7777-4777-8777-777777777777";

/** A project and a Claude Code folder of its own, with the origin sources laid out as the tools write them. */
function project(): { cwd: string; from: OriginSources } {
  const root = mkdtempSync(join(tmpdir(), "hitm-archive-"));
  process.env.CLAUDE_CONFIG_DIR = join(root, "claude");
  const cwd = join(root, "proj");
  const claude = join(cwd, ".claude");
  const from = { terms: join(claude, "terms.json"), ledgers: join(claude, "decisions"), tickets: join(claude, "tickets") };
  for (const dir of [from.ledgers, from.tickets, join(cwd, "docs", "decisions")]) mkdirSync(dir, { recursive: true });
  // Named from the project's real path, so made once the project is there.
  mkdirSync(transcriptsDir(cwd), { recursive: true });
  return { cwd, from };
}

const transcript = (session: string, text: string) => [
  JSON.stringify({ type: "user", uuid: `${session}-u`, parentUuid: null, sessionId: session, timestamp: "2026-12-18T10:00:00.000Z", cwd: "/x", message: { role: "user", content: text } }),
  JSON.stringify({ type: "assistant", uuid: `${session}-a`, parentUuid: `${session}-u`, sessionId: session, timestamp: "2026-12-18T10:00:01.000Z", cwd: "/x", message: { role: "assistant", content: [{ type: "text", text: "ok" }] } }),
].join("\n") + "\n";

function live(cwd: string, session: string, text = "hello"): string {
  const path = join(transcriptsDir(cwd), `${session}.jsonl`);
  writeFileSync(path, transcript(session, text));
  return path;
}

function sources(cwd: string, from: OriginSources): void {
  writeFileSync(from.terms, JSON.stringify({ version: 2, entries: { "hover card": { idea: "x", origin: { session: A, message: "m1", gist: "g" } }, plain: { idea: "y" } } }));
  writeFileSync(
    join(from.ledgers, `${B}.json`),
    JSON.stringify({ session: B, decisions: [{ id: 1, status: "decided", text: "t" }, { id: 2, status: "open", text: "u", origin: { session: F } }] }),
  );
  writeFileSync(join(from.ledgers, `${D}.json`), JSON.stringify({ session: D, decisions: [{ id: 1, status: "open", text: "t" }] }));
  writeFileSync(join(cwd, "docs", "decisions", "20261217-192308-x.md"), `---\nid: 20261217-192308\norigin: session ${C} message m2\n---\n# X\n`);
  writeFileSync(join(cwd, "docs", "decisions", "20261101-000000-old.md"), `---\nid: 20261101-000000\nstatus: replaced by 20261217-192308\norigin: session eeeeeeee #4\n---\n# Old\n`);
  writeFileSync(
    join(cwd, "docs", "decisions", "20261102-000000-amended.md"),
    `---\nid: 20261102-000000\n---\n# Amended\n\nText.\n\n## Amended 2026-12-21\n\norigin: session ${G} message m3\n\nMore.\n\n## Amended 2026-12-22\n\norigin: session 12345678 #7\n\nAgain.\n\n\`\`\`\n## Amended 2026-12-23\n\norigin: session 00000000 #1\n\`\`\`\n`,
  );
  writeFileSync(
    join(from.tickets, "FS-1.md"),
    `---\nkey: FS-1\n---\n\n## Cited\n\n- 2026-12-14T14:12:49.539Z session ${F} entry e1: "first"\n- 2026-12-16T15:10:05.861Z session ${D} entry e2: "later"\n`,
  );
}

test("origins: term entries, decided ledger rows, every ADR, and a ticket's first citation", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  const { ids, complete } = await originSessions(cwd, from);
  assert.equal(complete, true);
  // B: a decided row with no origin of its own is its ledger's session; D has open rows only,
  // and is cited second; F's open row does not count, its first citation does. G and
  // 12345678 are amendments' origins; the one in a code fence is not an amendment.
  assert.deepEqual([...ids].sort(), [A, B, C, "eeeeeeee", F, G, "12345678"].sort());
});

test("origins: a source that cannot be read leaves the result incomplete", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  writeFileSync(from.terms, "{ half");
  assert.equal((await originSessions(cwd, from)).complete, false);
});

test("sync copies each named transcript, an old ADR's session by its first characters", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  for (const s of [A, B, C, D, E]) live(cwd, s);
  const done = await syncArchive(cwd, await originSessions(cwd, from));
  assert.deepEqual(done.copied.sort(), [A, B, C, E].sort());
  assert.deepEqual(done.removed, []);
  assert.equal(readFileSync(join(archiveDir(cwd), `${E}.jsonl`), "utf8"), transcript(E, "hello"));
  assert.equal(existsSync(join(archiveDir(cwd), `${D}.jsonl`)), false);
});

test("sync copies again only when Claude Code's transcript is newer", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  const path = live(cwd, A);
  const origins = await originSessions(cwd, from);
  await syncArchive(cwd, origins);
  assert.deepEqual((await syncArchive(cwd, origins)).copied, []);
  writeFileSync(path, transcript(A, "hello again"));
  const later = new Date(Date.now() + 60_000);
  utimesSync(path, later, later);
  assert.deepEqual((await syncArchive(cwd, origins)).copied, [A]);
  assert.match(readFileSync(join(archiveDir(cwd), `${A}.jsonl`), "utf8"), /hello again/);
});

test("a copy outlives Claude Code's transcript, and goes only when nothing names its session", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  const path = live(cwd, A);
  live(cwd, B);
  await syncArchive(cwd, await originSessions(cwd, from));
  // Claude Code cleans the transcript up: the copy stays, and the session reads from it.
  unlinkSync(path);
  assert.deepEqual((await syncArchive(cwd, await originSessions(cwd, from))).removed, []);
  assert.equal(await transcriptFile(A, cwd), join(archiveDir(cwd), `${A}.jsonl`));
  assert.deepEqual(await archivedOnly(cwd), [A]);
  // While a source cannot be read, nothing is deleted on its say.
  writeFileSync(from.terms, "{ half");
  assert.deepEqual((await syncArchive(cwd, await originSessions(cwd, from))).removed, []);
  // Once the term entry goes, so does the copy; B's ledger still names B.
  writeFileSync(from.terms, JSON.stringify({ version: 2, entries: {} }));
  assert.deepEqual((await syncArchive(cwd, await originSessions(cwd, from))).removed, [A]);
  assert.equal(existsSync(join(archiveDir(cwd), `${B}.jsonl`)), true);
});

test("the SDK reads an archived transcript as it reads Claude Code's own, and Continue puts it back", async () => {
  const { cwd, from } = project();
  sources(cwd, from);
  const path = live(cwd, A, "the first message");
  const before = await sessionMessages(A, cwd);
  await syncArchive(cwd, await originSessions(cwd, from));
  unlinkSync(path);
  const after = await sessionMessages(A, cwd);
  assert.equal(after.length, 2);
  assert.deepEqual(after, before);
  assert.equal((await sessionInfo(A, cwd))?.sessionId, A);
  assert.deepEqual(await sessionMessages(D, cwd), []);
  assert.equal(await restoreTranscript(A, cwd), true);
  assert.equal(readFileSync(path, "utf8"), transcript(A, "the first message"));
  assert.equal(statSync(path).mtimeMs, statSync(join(archiveDir(cwd), `${A}.jsonl`)).mtimeMs);
  assert.equal(await restoreTranscript(D, cwd), false);
});
