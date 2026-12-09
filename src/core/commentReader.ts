// The comments of a code file, as `terms comments --serve` reads them (P91): Pygments'
// lexer for the file's name finds them, so the terms server and the `terms` tool
// read the same comments in every language Pygments knows, and neither keeps
// rules of its own for each. One `terms` process serves every request; it starts
// on the first and again after it stops. Without `terms`, no file has comments.
// Kept free of VS Code: the terms server runs it.

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { createInterface } from "node:readline";

/** A code file's comments: TEXT with everything else blanked, at their places, and the lexer that read them. */
export interface CodeComments {
  language: string;
  text: string;
  /**
   * When several lexers claim the file's name, read its comments differently, and
   * no `linguist-language` attribute chose one: those lexers, the one that read it
   * first, and the name PATTERN to ask about (`*.fs`).
   */
  undecided?: string[];
  pattern?: string;
}

interface Pending {
  resolve: (found: CodeComments | undefined) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** How long one request may take before it is answered with no comments. */
const TIMEOUT_MS = 10_000;
/** How long after the process fails to start before it is tried again. */
const RETRY_MS = 30_000;

// ADR 20261209-150032: the server reads comments through `terms comments`, not with rules of its own.
export class CommentReader {
  private child?: ChildProcessWithoutNullStreams;
  private next = 1;
  private readonly pending = new Map<number, Pending>();
  private failedAt = -Infinity;
  private readonly command: string;
  private readonly args: string[];
  private readonly log: (line: string) => void;

  /** COMMAND and ARGS start the server: `terms comments --serve`. */
  constructor(command: string, args: string[] = ["comments", "--serve"], log: (line: string) => void = () => {}) {
    this.command = command;
    this.args = args;
    this.log = log;
  }

  /**
   * The comments of TEXT, the file PATH (its name picks the lexer), else of
   * LANGUAGE (an editor's language id, tried as a lexer's alias); undefined for a
   * file that is not code, or when `terms` cannot answer.
   */
  read(path: string, text: string, language?: string): Promise<CodeComments | undefined> {
    const child = this.process();
    if (!child) return Promise.resolve(undefined);
    const id = this.next++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.settle(id, undefined), TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      child.stdin.write(`${JSON.stringify({ id, path, text, ...(language ? { language } : {}) })}\n`);
    });
  }

  dispose(): void {
    this.child?.kill();
    this.child = undefined;
    for (const id of [...this.pending.keys()]) this.settle(id, undefined);
  }

  private process(): ChildProcessWithoutNullStreams | undefined {
    if (this.child) return this.child;
    if (Date.now() - this.failedAt < RETRY_MS) return undefined;
    let child: ChildProcessWithoutNullStreams;
    try {
      child = spawn(this.command, this.args, { stdio: "pipe" });
    } catch (err) {
      this.failed(`cannot start ${this.command}: ${(err as Error).message}`);
      return undefined;
    }
    this.child = child;
    child.stdin.on("error", () => {});
    child.stderr.on("data", (chunk: Buffer) => this.log(`terms comments: ${chunk.toString().trim()}`));
    createInterface({ input: child.stdout }).on("line", (line) => this.answer(line));
    const gone = (why: string) => {
      if (this.child !== child) return;
      this.child = undefined;
      this.failed(why);
    };
    child.on("error", (err) => gone(`cannot start ${this.command}: ${err.message}`));
    child.on("exit", (code) => gone(`${this.command} comments stopped (${code})`));
    return child;
  }

  private failed(why: string): void {
    this.log(why);
    this.failedAt = Date.now();
    for (const id of [...this.pending.keys()]) this.settle(id, undefined);
  }

  private answer(line: string): void {
    let reply: { id?: unknown; language?: unknown; text?: unknown; error?: unknown; undecided?: unknown; pattern?: unknown };
    try {
      reply = JSON.parse(line);
    } catch {
      return;
    }
    if (typeof reply.id !== "number") return;
    if (typeof reply.error === "string") this.log(`terms comments: ${reply.error}`);
    const undecided = Array.isArray(reply.undecided) && typeof reply.pattern === "string" ? { undecided: reply.undecided.map(String), pattern: reply.pattern } : {};
    const found = typeof reply.text === "string" && typeof reply.language === "string" ? { language: reply.language, text: reply.text, ...undecided } : undefined;
    this.settle(reply.id, found);
  }

  private settle(id: number, found: CodeComments | undefined): void {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    p.resolve(found);
  }
}
