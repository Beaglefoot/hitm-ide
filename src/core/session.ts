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
  /** More system prompt after the markup instructions, such as a side discussion's rules. */
  appendPrompt?: string;
  /** Tools the model never sees, such as the editing tools in a side discussion. */
  disallowedTools?: string[];
  /** SDK hooks, such as one that rewrites commands before they run. */
  hooks?: Options["hooks"];
}

export interface ContextUsage {
  total: number;
  max: number;
  percentage: number;
}

export interface SessionEvents {
  entry(entry: Entry): void;
  busy(busy: boolean): void;
  /** Claude is thinking, or stopped; see {@link thinkingAfter}. */
  thinking(thinking: boolean): void;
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

/**
 * Copies a session's transcript into a new session and returns its id. With
 * upTo, the copy stops at that message (inclusive), such as the last finished
 * reply of a session that is still working.
 */
export async function forkSession(sessionId: string, cwd: string, upTo?: string): Promise<string> {
  const { forkSession: fork } = await loadSdk();
  const { sessionId: id } = await fork(sessionId, { dir: cwd, ...(upTo ? { upToMessageId: upTo } : {}) });
  return id;
}

/** One answer to one prompt, with no tools, hooks or saved transcript. */
export async function ask(prompt: string, cwd: string, model?: string): Promise<string> {
  const { query } = await loadSdk();
  const q = query({
    prompt,
    options: { cwd, tools: [], settingSources: [], persistSession: false, maxTurns: 1, ...(model ? { model } : {}) },
  });
  const parts: string[] = [];
  for await (const m of q) {
    if (m.type === "assistant" && !m.parent_tool_use_id) {
      for (const b of m.message.content) if (b.type === "text") parts.push(b.text);
    }
    if (m.type === "result" && m.subtype !== "success") throw new Error(m.subtype);
  }
  return parts.join("\n").trim();
}

/** A one-line summary of a tool call, such as the command or the file. */
export function toolSummary(name: string, input: Record<string, unknown>): string {
  const pick = (key: string) => (typeof input[key] === "string" ? (input[key] as string) : undefined);
  const text =
    pick("command") ?? pick("file_path") ?? pick("pattern") ?? pick("url") ?? pick("query") ??
    pick("description") ?? pick("prompt") ?? JSON.stringify(input);
  const line = text.split("\n")[0];
  return line.length > 160 ? line.slice(0, 157) + "…" : line;
}

/**
 * Whether Claude is thinking after message m: false while a tool runs and once
 * the turn is over. Thinking is all the time the model works before its next
 * text or tool call shows.
 */
export function thinkingAfter(m: SDKMessage, now: boolean): boolean {
  switch (m.type) {
    case "assistant":
      if (m.parent_tool_use_id) return now;
      // A tool call waits for its tool; after text or a thinking block Claude goes on.
      return !m.message.content.some((b) => b.type === "tool_use");
    case "user":
      // Tool results go back to Claude, who works on them.
      return m.parent_tool_use_id ? now : true;
    case "result":
      return false;
    default:
      return now;
  }
}

export class ClaudeSession {
  private query?: Query;
  private inbox?: Inbox;
  private sessionId: string;
  private started: boolean;
  /** The last reply of the last finished turn: where a fork of a working session stops. */
  private lastDone?: string;
  private lastReply?: string;
  private busyNow = false;
  private thinkingNow = false;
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

  get hasTranscript() {
    return this.started;
  }

  /** Where to fork from: undefined means the whole transcript. */
  get forkPoint(): string | undefined {
    return this.busyNow ? this.lastDone : undefined;
  }

  /** The context size, while the session's process is running. */
  async contextUsage(): Promise<ContextUsage | undefined> {
    try {
      const u = await this.query?.getContextUsage();
      return u ? { total: u.totalTokens, max: u.maxTokens, percentage: u.percentage } : undefined;
    } catch {
      return undefined;
    }
  }

  async send(text: string): Promise<void> {
    if (!this.inbox) await this.start();
    this.busyNow = true;
    this.on.busy(true);
    this.setThinking(true);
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
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: o.appendPrompt ? `${MARKUP_PROMPT}\n\n${o.appendPrompt}` : MARKUP_PROMPT,
      },
      canUseTool: o.canUseTool,
      ...(o.disallowedTools ? { disallowedTools: o.disallowedTools } : {}),
      ...(o.hooks ? { hooks: o.hooks } : {}),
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
      this.busyNow = false;
      this.on.busy(false);
      this.setThinking(false);
    }
  }

  private setThinking(thinking: boolean): void {
    if (thinking === this.thinkingNow) return;
    this.thinkingNow = thinking;
    this.on.thinking(thinking);
  }

  private handle(m: SDKMessage): void {
    this.setThinking(thinkingAfter(m, this.thinkingNow));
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
      this.lastReply = m.uuid;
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
      this.lastDone = this.lastReply;
      this.busyNow = false;
      if (m.subtype !== "success") {
        const errors = "errors" in m && Array.isArray(m.errors) ? m.errors.join("; ") : "";
        this.on.entry({ id: randomUUID(), kind: "error", text: `${m.subtype}${errors ? `: ${errors}` : ""}` });
      }
      this.on.busy(false);
    }
  }
}
