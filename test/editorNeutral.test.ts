// P52: the terms server and src/core/ stay usable without VS Code, so another editor
// (Zed) can run the server as it is. One test follows the server's imports and reads
// every file in src/core/; the other starts the server from source over stdio, as a
// plain LSP client would, with no HITM options, and asks it what Zed would ask.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const SERVER = join(root, "src", "termsServer.ts");
const VSCODE = /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["']vscode["']/;
const RELATIVE = /(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;

/** FILE and every file of this repository it imports, directly or not. */
function importGraph(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  for (const m of readFileSync(file, "utf8").matchAll(RELATIVE)) importGraph(resolve(dirname(file), m[1]), seen);
  return seen;
}

test("the terms server and src/core/ import nothing from VS Code", () => {
  // ADR 20261222-093543: the terms server and src/core/ need nothing from VS Code, and tests keep it so.
  const files = new Set([
    ...importGraph(SERVER),
    ...readdirSync(join(root, "src", "core")).filter((f) => f.endsWith(".ts")).map((f) => join(root, "src", "core", f)),
  ]);
  assert.ok(files.size > 20, "the server's imports were followed");
  const bound = [...files].filter((f) => VSCODE.test(readFileSync(f, "utf8"))).map((f) => f.slice(root.length + 1));
  assert.deepEqual(bound, []);
  // Its imports outside src/core/ are only the server itself.
  assert.deepEqual([...importGraph(SERVER)].filter((f) => !f.startsWith(join(root, "src", "core"))).map((f) => f.slice(root.length + 1)), ["src/termsServer.ts"]);
});

/** A language server over stdio, asked as a plain client asks: requests, and the diagnostics it publishes. */
class Client {
  private readonly proc;
  private buf = Buffer.alloc(0);
  private id = 0;
  private readonly waiting = new Map<number, (result: unknown) => void>();
  readonly diagnostics = new Map<string, Array<{ message: string; range: { start: { line: number; character: number } } }>>();
  private readonly published: Array<() => void> = [];

  constructor(cwd: string, env: NodeJS.ProcessEnv) {
    this.proc = spawn(process.execPath, [SERVER, "--stdio"], { cwd, env, stdio: ["pipe", "pipe", "ignore"] });
    this.proc.stdout.on("data", (d: Buffer) => this.read(d));
  }

  private read(d: Buffer): void {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const end = this.buf.indexOf("\r\n\r\n");
      if (end < 0) return;
      const length = Number(/Content-Length: (\d+)/i.exec(this.buf.subarray(0, end).toString())?.[1]);
      if (this.buf.length < end + 4 + length) return;
      const m = JSON.parse(this.buf.subarray(end + 4, end + 4 + length).toString());
      this.buf = this.buf.subarray(end + 4 + length);
      if (m.method === "textDocument/publishDiagnostics") {
        this.diagnostics.set(m.params.uri, m.params.diagnostics);
        this.published.splice(0).forEach((f) => f());
      } else if (m.method && m.id !== undefined) {
        // A request from the server (workspace/configuration and the like): a plain client has nothing to say.
        this.send({ jsonrpc: "2.0", id: m.id, result: null });
      } else if (m.id !== undefined) {
        this.waiting.get(m.id)?.(m.result);
        this.waiting.delete(m.id);
      }
    }
  }

  private send(m: object): void {
    const s = JSON.stringify(m);
    this.proc.stdin.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`);
  }

  request<T>(method: string, params: object): Promise<T> {
    const id = ++this.id;
    return new Promise((done) => {
      this.waiting.set(id, done as (result: unknown) => void);
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: object): void {
    this.send({ jsonrpc: "2.0", method, params });
  }

  /** Waits until the server has published diagnostics for URI with at least one in them. */
  async diagnosed(uri: string, ms = 15_000): Promise<NonNullable<ReturnType<Client["diagnostics"]["get"]>>> {
    const until = Date.now() + ms;
    while (!this.diagnostics.get(uri)?.length) {
      if (Date.now() > until) throw new Error(`no diagnostics for ${uri}`);
      await new Promise<void>((done) => {
        this.published.push(done);
        setTimeout(done, 250);
      });
    }
    return this.diagnostics.get(uri)!;
  }

  async close(): Promise<void> {
    await Promise.race([this.request("shutdown", {}), new Promise((done) => setTimeout(done, 2000))]);
    this.notify("exit", {});
    this.proc.kill();
  }
}

test("the terms server answers a plain LSP client, with no HITM options", { timeout: 60_000 }, async () => {
  // The repository's tools first on PATH: unbundled, the server runs them by name.
  const tools = ["terms", "places", "dec"].map((t) => join(root, "tools", t, "scripts"));
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: [...tools, process.env.PATH ?? ""].join(delimiter) };
  delete env.CLAUDE_CODE_SESSION_ID;
  // Its real path: on macOS the temp folder is a link, which `terms path` resolves.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "hitm-neutral-")));
  const terms = (...args: string[]) => execFileSync("terms", args, { cwd: dir, env, stdio: "pipe" });
  terms("propose", "The", "small", "card", "over", "a", "word", "-w", "hover", "card", "-w", "pop-up", "-r", "hover", "card");
  terms("1", "hover", "card");
  const file = join(dir, "notes.md");
  const text = "# Notes\n\nA pop-up shows here. The hover card works.\n";
  writeFileSync(file, text);
  const uri = pathToFileURL(file).href;

  const client = new Client(dir, env);
  try {
    // Capabilities as a minimal editor states them: no dynamic registration, no refresh.
    const init = await client.request<{ capabilities: Record<string, unknown> }>("initialize", {
      processId: process.pid,
      rootUri: pathToFileURL(dir).href,
      workspaceFolders: [{ uri: pathToFileURL(dir).href, name: "notes" }],
      capabilities: { textDocument: { hover: { contentFormat: ["markdown", "plaintext"] } } },
    });
    const caps = init.capabilities;
    assert.equal(caps.hoverProvider, true);
    assert.equal(caps.definitionProvider, true);
    assert.equal(caps.referencesProvider, true);
    assert.ok(caps.semanticTokensProvider, "colours by semantic tokens, registered up front");
    // What only VS Code's client does is not offered: renaming a term, an ADR's lens.
    assert.equal(caps.renameProvider, undefined);
    assert.equal(caps.codeLensProvider, undefined);
    client.notify("initialized", {});
    client.notify("textDocument/didOpen", { textDocument: { uri, languageId: "markdown", version: 1, text } });

    const diagnostics = await client.diagnosed(uri);
    assert.deepEqual(
      diagnostics.map((d) => [d.message, d.range.start.line, d.range.start.character]),
      [['"pop-up" is retired: use "hover card" (T1)', 2, 2]],
    );

    const at = { textDocument: { uri }, position: { line: 2, character: text.split("\n")[2].indexOf("hover card") + 2 } };
    const hover = await client.request<{ contents: { kind: string; value: string } } | null>("textDocument/hover", at);
    assert.equal(hover?.contents.kind, "markdown");
    assert.match(hover!.contents.value, /^\*\*hover card\*\* · T1\n\nThe small card over a word\n\nNot: `pop-up`/);
    // Plain Markdown: the chips and coloured pills are VS Code's card, drawn by its client.
    assert.doesNotMatch(hover!.contents.value, /<span|command:/);

    const definition = await client.request<{ uri: string } | null>("textDocument/definition", at);
    assert.equal(definition?.uri, pathToFileURL(join(dir, ".claude", "terms.json")).href);

    const fixes = await client.request<Array<{ title: string }>>("textDocument/codeAction", {
      textDocument: { uri },
      range: { start: { line: 2, character: 3 }, end: { line: 2, character: 3 } },
      context: { diagnostics },
    });
    const titles = fixes.map((f) => f.title);
    assert.ok(titles.some((t) => /hover card/.test(t)) && titles.some((t) => /Not this idea here/.test(t)), `quick fixes: ${titles.join(", ")}`);
  } finally {
    await client.close();
  }
});
