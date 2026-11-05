// One conversation with Claude through the Agent SDK, in streaming-input mode:
// the session stays open between messages, and each message the user sends is
// one more input. Free of VS Code, so it can be driven from a plain Node script.

import type { CanUseTool, Options, Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";
import type { Entry } from "./types.ts";
import { MARKUP_PROMPT } from "./prompt.ts";

export interface SessionOptions {
  cwd: string;
  sessionId: string;
  /** True when the session already has a transcript to resume. */
  started: boolean;
  model?: string;
  permissionMode?: Options["permissionMode"];
  canUseTool?: CanUseTool;
}

export interface SessionEvents {
  entry(entry: Entry): void;
  busy(busy: boolean): void;
  /** The session id changed, or the first message started the transcript. */
  session(sessionId: string): void;
}

/** An async queue the SDK reads user messages from. */
class Inbox implements AsyncIterable<SDKUserMessage> {
  private items: SDKUserMessage[] = [];
  private waiting?: (r: IteratorResult<SDKUserMessage>) => void;
  private done = false;

  push(item: SDKUserMessage) {
    if (this.waiting) {
      const w = this.waiting;
      this.waiting = undefined;
      w({ value: item, done: false });
    } else this.items.push(item);
  }

  end() {
    this.done = true;
    this.waiting?.({ value: undefined, done: true });
    this.waiting = undefined;
  }

  [Symbol.asyncIterator](): AsyncIterator<SDKUserMessage> {
    return {
      next: () => {
        const item = this.items.shift();
        if (item) return Promise.resolve({ value: item, done: false });
        if (this.done) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => (this.waiting = resolve));
      },
    };
  }
}

type Sdk = typeof import("@anthropic-ai/claude-agent-sdk");
let sdk: Promise<Sdk> | undefined;
// The SDK is an ES module; the extension bundle is CommonJS, so load it lazily.
const loadSdk = () => (sdk ??= import("@anthropic-ai/claude-agent-sdk"));

/** A one-line summary of a tool call, such as the command or the file. */
export function toolSummary(name: string, input: Record<string, unknown>): string {
  const pick = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : undefined);
  const text =
    pick("command") ?? pick("file_path") ?? pick("pattern") ?? pick("url") ?? pick("query") ??
    pick("description") ?? pick("prompt") ?? JSON.stringify(input);
  const line = text.split("\n")[0];
  return line.length > 160 ? line.slice(0, 157) + "…" : line;
}

export class ClaudeSession {
  private query?: Query;
  private inbox?: Inbox;
  private sessionId: string;
  private started: boolean;
  private readonly options: SessionOptions;
  private readonly on: SessionEvents;

  constructor(options: SessionOptions, on: SessionEvents) {
    this.options = options;
    this.on = on;
    this.sessionId = options.sessionId;
    this.started = options.started;
  }

  get id() {
    return this.sessionId;
  }

  async send(text: string): Promise<void> {
    if (!this.inbox) await this.start();
    this.on.busy(true);
    this.inbox!.push({
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      session_id: this.sessionId,
      uuid: randomUUID(),
    } as SDKUserMessage);
  }

  async interrupt(): Promise<void> {
    await this.query?.interrupt();
  }

  close(): void {
    this.inbox?.end();
    this.query?.close();
    this.inbox = undefined;
    this.query = undefined;
  }

  private async start(): Promise<void> {
    const { query } = await loadSdk();
    const o = this.options;
    const inbox = new Inbox();
    const options: Options = {
      cwd: o.cwd,
      systemPrompt: { type: "preset", preset: "claude_code", append: MARKUP_PROMPT },
      canUseTool: o.canUseTool,
      ...(this.started ? { resume: this.sessionId } : { sessionId: this.sessionId }),
      ...(o.model ? { model: o.model } : {}),
      ...(o.permissionMode ? { permissionMode: o.permissionMode } : {}),
    };
    this.inbox = inbox;
    this.query = query({ prompt: inbox, options });
    void this.pump(this.query, inbox);
  }

  private async pump(q: Query, inbox: Inbox): Promise<void> {
    try {
      for await (const message of q) this.handle(message);
    } catch (err) {
      this.on.entry({ id: randomUUID(), kind: "error", text: String((err as Error)?.message ?? err) });
    } finally {
      // The process ended; the next send starts a new one that resumes the transcript.
      if (this.inbox === inbox) {
        this.inbox = undefined;
        this.query = undefined;
      }
      this.on.busy(false);
    }
  }

  private handle(m: SDKMessage): void {
    if (m.type === "system" && m.subtype === "init") {
      if (m.session_id !== this.sessionId || !this.started) {
        this.sessionId = m.session_id;
        this.started = true;
        this.on.session(m.session_id);
      }
      return;
    }
    if (m.type === "assistant") {
      // Subagents' own messages stay out of the conversation.
      if (m.parent_tool_use_id) return;
      for (const block of m.message.content) {
        if (block.type === "text" && block.text.trim()) {
          this.on.entry({ id: randomUUID(), kind: "assistant", text: block.text });
        } else if (block.type === "tool_use") {
          const input = (block.input ?? {}) as Record<string, unknown>;
          this.on.entry({ id: block.id, kind: "tool", tool: block.name, text: toolSummary(block.name, input) });
        }
      }
      if (m.error) this.on.entry({ id: randomUUID(), kind: "error", text: `Claude: ${m.error}` });
      return;
    }
    if (m.type === "result") {
      if (m.subtype !== "success") {
        const errors = "errors" in m && Array.isArray(m.errors) ? m.errors.join("; ") : "";
        this.on.entry({ id: randomUUID(), kind: "error", text: `${m.subtype}${errors ? `: ${errors}` : ""}` });
      }
      this.on.busy(false);
    }
  }
}
