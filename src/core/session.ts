// One conversation with Claude through the Agent SDK, in streaming-input mode:
// the session stays open between messages, and each message the user sends is
// one more input. Free of VS Code, so it can be driven from a plain Node script.

import type { CanUseTool, ModelInfo, Options, Query, SDKMessage, SDKUserMessage, SlashCommand } from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";
import type { Activity, Entry, ToolDetail } from "./types.ts";
import { Activities, toolSummary } from "./activity.ts";
import { bundledPlugin, pathWithBundled, terminalOnly } from "./commands.ts";
import { claudeCode } from "./claudeCode.ts";
import { markupPrompt } from "./prompt.ts";
import { ReplyStream } from "./stream.ts";
import { describeCall, resultText, rowCounts, withResult } from "./toolCall.ts";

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
  /** The item prefixes the project's Markdown files define, read when the session starts, for the markup prompt. */
  documentPrefixes?: () => Array<{ prefix: string; files: string[] }>;
  /** Whether the project has decision files in docs/decisions/, for the markup prompt. */
  hasDecisions?: () => boolean;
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
  /**
   * An entry to show. One whose id came before replaces it: a reply grows a
   * finished paragraph at a time, and its full text comes last under the same id.
   */
  entry(entry: Entry): void;
  busy(busy: boolean): void;
  /** What the session has going on changed; see {@link Activities}. */
  activity(list: Activity[]): void;
  /** The session id changed, or the first message started the transcript. */
  session(sessionId: string): void;
  /** Claude Code's guess at what the user will type next, sent after a turn. */
  suggestion(text: string): void;
  /** The model the session runs on, as its process reports when a turn starts. */
  model?(id: string): void;
  /** An MCP tool Claude called returned, such as a tracker read. */
  toolResult?(call: ToolResult): void;
  /**
   * Claude Code answered a slash command, such as `/mcp`, by saying it shows it only in
   * its terminal UI. With this event the answer is not shown as a reply: the listener
   * opens the command there.
   */
  terminalOnly?(command: string): void;
}

/** What an MCP tool was asked and what it returned. */
export interface ToolResult {
  tool: string;
  input: Record<string, unknown>;
  text: string;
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
export const loadSdk = () => (sdk ??= import("@anthropic-ai/claude-agent-sdk"));

/**
 * The SDK's query, run on the Claude Code installed on the user's machine. Throws, with
 * what to do, when there is none or its version does not suit the SDK.
 */
export async function sdkQuery(): Promise<Sdk["query"]> {
  const [{ query }, claude] = await Promise.all([loadSdk(), claudeCode()]);
  if ("error" in claude) throw new Error(claude.error);
  return (params) => query({ ...params, options: { ...params.options, pathToClaudeCodeExecutable: claude.path } });
}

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

/** What Claude Code offers in a folder before any message: the skills and commands, and the models. */
/** The plugins that hold `dec` and `terms` outside the extension, as a user may have them. */
const USER_COPIES = { "dec@skills-dir": false, "terms@skills-dir": false, "hitm@hitm": false, "dec@hitm": false, "terms@hitm": false };

export interface Offered {
  commands: SlashCommand[];
  models: ModelInfo[];
}

/**
 * The skills and commands Claude Code offers in a folder, for `/` in the composer,
 * and the models, for the top bar. Starts a process that is never sent a message,
 * with hooks off and nothing saved, so both are there before the first message and
 * cost no tokens.
 */
export async function offered(cwd: string): Promise<Offered> {
  const query = await sdkQuery();
  const never: AsyncIterable<SDKUserMessage> = { [Symbol.asyncIterator]: () => ({ next: () => new Promise(() => {}) }) };
  const q = query({ prompt: never, options: { cwd, persistSession: false, settings: { disableAllHooks: true } } });
  try {
    const { commands, models } = await q.initializationResult();
    return { commands, models };
  } finally {
    q.close();
  }
}

/** One answer to one prompt, with no tools, hooks or saved transcript. */
export async function ask(prompt: string, cwd: string, model?: string): Promise<string> {
  const query = await sdkQuery();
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

/** How many recent tool calls a session keeps in full; older ones are read from the transcript. */
const MAX_CALLS = 200;

export class ClaudeSession {
  private query?: Query;
  private inbox?: Inbox;
  private sessionId: string;
  private started: boolean;
  /** The last reply of the last finished turn: where a fork of a working session stops. */
  private lastDone?: string;
  private lastReply?: string;
  private busyNow = false;
  private readonly activities = new Activities();
  private readonly stream = new ReplyStream();
  /** MCP calls waiting for their result, by tool_use id. */
  private readonly mcpCalls = new Map<string, { tool: string; input: Record<string, unknown> }>();
  /**
   * This process's recent tool calls in full, by tool_use id, for the row that
   * expands under each: the transcript may not have the result written yet.
   */
  private readonly calls = new Map<string, { entry: Entry; detail: ToolDetail }>();
  private readonly options: SessionOptions;
  private readonly on: SessionEvents;
  /** The model asked for: the options' at first, then each one switched to. Undefined is Claude Code's default. */
  private model?: string;

  constructor(options: SessionOptions, on: SessionEvents) {
    this.options = options;
    this.on = on;
    this.sessionId = options.sessionId;
    this.started = options.started;
    this.model = options.model;
  }

  /**
   * Switches the model from the next response on; undefined goes back to Claude
   * Code's default. A running process switches without restarting, and a process
   * started later starts on it.
   */
  async setModel(model: string | undefined): Promise<void> {
    await this.query?.setModel(model);
    this.model = model;
  }

  get id() {
    return this.sessionId;
  }

  /** A recent tool call of this session in full, with its result once it came. */
  toolCall(id: string): ToolDetail | undefined {
    return this.calls.get(id)?.detail;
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

  /** Sends a user message; uuid becomes its id in the transcript, for links to it. */
  async send(text: string, uuid: string = randomUUID()): Promise<void> {
    if (!this.inbox) await this.start();
    this.busyNow = true;
    this.on.busy(true);
    if (this.activities.start()) this.on.activity(this.activities.list());
    this.inbox!.push({
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      session_id: this.sessionId,
      uuid,
    } as SDKUserMessage);
  }

  async interrupt(): Promise<void> {
    await this.query?.interrupt();
  }

  /** Stops one background task, such as a shell or a monitor, and leaves the rest running. */
  async stopTask(taskId: string): Promise<void> {
    await this.query?.stopTask(taskId);
  }

  close(): void {
    this.inbox?.end();
    this.query?.close();
    this.inbox = undefined;
    this.query = undefined;
  }

  private async start(): Promise<void> {
    const query = await sdkQuery();
    const o = this.options;
    const inbox = new Inbox();
    const markup = markupPrompt(o.documentPrefixes?.(), o.hasDecisions?.());
    const options: Options = {
      cwd: o.cwd,
      systemPrompt: {
        type: "preset",
        preset: "claude_code",
        append: o.appendPrompt ? `${markup}\n\n${o.appendPrompt}` : markup,
      },
      canUseTool: o.canUseTool,
      // ADR 20261217-102448, ADR 20261217-115717: Claude's own `terms` and `dec` calls
      // run the copies the extension ships, first on the session's PATH; nothing is
      // linked into the home folder.
      env: { ...process.env, PATH: pathWithBundled() },
      // ADR 20261221-162050: the hitm plugin's skills and hooks reach the panel's sessions
      // only; the extension loads the copy it ships for this session, and turns off any
      // copy installed for the user, so its rules are not injected twice.
      ...(bundledPlugin ? { plugins: [{ type: "local" as const, path: bundledPlugin }], settings: { enabledPlugins: USER_COPIES } } : {}),
      // Off on the first turn, in plan mode, and when settings.json has promptSuggestionEnabled: false.
      promptSuggestions: true,
      // Text deltas, so a reply shows a finished paragraph at a time.
      includePartialMessages: true,
      ...(o.disallowedTools ? { disallowedTools: o.disallowedTools } : {}),
      ...(o.hooks ? { hooks: o.hooks } : {}),
      ...(this.started ? { resume: this.sessionId } : { sessionId: this.sessionId }),
      ...(this.model ? { model: this.model } : {}),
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
      this.stream.reset();
      this.on.busy(false);
      if (this.activities.clear()) this.on.activity(this.activities.list());
    }
  }

  private handle(m: SDKMessage): void {
    if (this.activities.apply(m)) this.on.activity(this.activities.list());
    if (m.type === "system" && m.subtype === "init") {
      if (m.model) this.on.model?.(m.model);
      if (m.session_id !== this.sessionId || !this.started) {
        this.sessionId = m.session_id;
        this.started = true;
        this.on.session(m.session_id);
      }
      return;
    }
    if (m.type === "stream_event") {
      if (m.parent_tool_use_id) return;
      const shown = this.stream.event(m);
      if (shown) this.on.entry({ id: shown.id, kind: "assistant", text: shown.text });
      return;
    }
    if (m.type === "prompt_suggestion") {
      this.on.suggestion(m.suggestion);
      return;
    }
    if (m.type === "assistant") {
      // Subagents' own messages stay out of the conversation.
      if (m.parent_tool_use_id) return;
      // A command's answer is a message Claude Code writes itself, under the model "<synthetic>".
      const answer = m.message.model === "<synthetic>" ? m.message.content.map((b) => (b.type === "text" ? b.text : "")).join("") : "";
      const command = answer && this.on.terminalOnly ? terminalOnly(answer) : undefined;
      if (command) {
        this.on.terminalOnly!(command);
        return;
      }
      this.lastReply = m.uuid;
      for (const block of m.message.content) {
        if (block.type === "text" && block.text.trim()) {
          this.on.entry({ id: this.stream.idFor(block.text), kind: "assistant", text: block.text });
        } else if (block.type === "tool_use") {
          const input = (block.input ?? {}) as Record<string, unknown>;
          const entry: Entry = { id: block.id, kind: "tool", tool: block.name, text: toolSummary(block.name, input) };
          this.calls.set(block.id, { entry, detail: describeCall(block.name, input) });
          if (this.calls.size > MAX_CALLS) this.calls.delete(this.calls.keys().next().value!);
          this.on.entry(entry);
          if (block.name.startsWith("mcp__") && this.on.toolResult) this.mcpCalls.set(block.id, { tool: block.name, input });
        }
      }
      if (m.error) this.on.entry({ id: randomUUID(), kind: "error", text: `Claude: ${m.error}` });
      return;
    }
    if (m.type === "user" && !m.parent_tool_use_id) {
      const content = m.message.content;
      if (!Array.isArray(content)) return;
      for (const block of content) {
        if (block.type !== "tool_result") continue;
        const kept = this.calls.get(block.tool_use_id);
        if (kept) {
          // Claude Code's own result is the message's, so it is this block's only when the block is alone.
          const structured = content.length === 1 ? m.tool_use_result : undefined;
          kept.detail = withResult(kept.detail, block.content, block.is_error, structured);
          // The row turns red, or gets an edit's line counts: the entry comes again, marked.
          const mark = block.is_error ? { failed: true } : rowCounts(kept.detail);
          if (Object.keys(mark).length) this.on.entry((kept.entry = { ...kept.entry, ...mark }));
        }
        const call = this.mcpCalls.get(block.tool_use_id);
        if (!call) continue;
        this.mcpCalls.delete(block.tool_use_id);
        if (!block.is_error) this.on.toolResult?.({ ...call, text: resultText(block.content) });
      }
      return;
    }
    if (m.type === "result") {
      this.stream.reset();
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
