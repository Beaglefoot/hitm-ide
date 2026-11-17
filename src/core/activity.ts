// What a session has going on: Claude thinking, tool calls waiting for their
// results, and background tasks such as shells, monitors and subagents. The
// panel's activity spinner counts these and its hover card lists them.

import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import type { Activity } from "./types.ts";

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

const TOOL_KINDS: Record<string, string> = { Bash: "shell", Task: "subagent", Agent: "subagent", Monitor: "monitor", Workflow: "workflow" };
const TASK_KINDS: Record<string, string> = { local_bash: "shell", local_agent: "subagent", local_workflow: "workflow", mcp_task: "MCP task" };

function taskKind(type: string): string {
  if (TASK_KINDS[type]) return TASK_KINDS[type];
  if (type.includes("monitor")) return "monitor";
  return type.replace(/^local_/, "").replace(/_/g, " ");
}

export class Activities {
  /** When Claude started thinking, or undefined when not thinking. */
  private thinking?: number;
  private tools = new Map<string, Activity>();
  private tasks = new Map<string, Activity>();

  /** Thinking first, then tool calls and background tasks in the order they started. */
  list(): Activity[] {
    const thinking: Activity[] = this.thinking === undefined ? [] : [{ id: "thinking", kind: "thinking", text: "", since: this.thinking }];
    return [...thinking, ...this.tools.values(), ...this.tasks.values()];
  }

  /** The user sent a message, so Claude starts thinking. True when the list changed. */
  start(now = Date.now()): boolean {
    if (this.thinking !== undefined) return false;
    this.thinking = now;
    return true;
  }

  /** Applies one message from the SDK. True when the list changed. */
  apply(m: SDKMessage, now = Date.now()): boolean {
    const before = this.key();
    if (thinkingAfter(m, this.thinking !== undefined)) this.thinking ??= now;
    else this.thinking = undefined;

    if (m.type === "assistant" && !m.parent_tool_use_id) {
      for (const b of m.message.content) {
        if (b.type !== "tool_use") continue;
        const input = (b.input ?? {}) as Record<string, unknown>;
        this.tools.set(b.id, { id: b.id, kind: TOOL_KINDS[b.name] ?? b.name, text: toolSummary(b.name, input), since: now });
      }
    } else if (m.type === "user" && !m.parent_tool_use_id && Array.isArray(m.message.content)) {
      for (const b of m.message.content) if (b.type === "tool_result") this.tools.delete(b.tool_use_id);
    } else if (m.type === "result") {
      // The turn is over, interrupted or not: no tool call of it is still waiting.
      this.tools.clear();
    } else if (m.type === "system" && m.subtype === "background_tasks_changed") {
      // The SDK sends the whole set each time; housekeeping ("ambient") tasks are not activity.
      const next = new Map<string, Activity>();
      for (const t of m.tasks) {
        if (t.ambient) continue;
        const since = this.tasks.get(t.task_id)?.since ?? now;
        next.set(t.task_id, { id: t.task_id, kind: taskKind(t.task_type), text: t.description, since, background: true });
      }
      this.tasks = next;
    }
    return this.key() !== before;
  }

  /** The session's process ended, and everything it ran with it. True when the list changed. */
  clear(): boolean {
    const changed = this.key() !== "";
    this.thinking = undefined;
    this.tools.clear();
    this.tasks.clear();
    return changed;
  }

  private key(): string {
    return this.list().map((a) => `${a.id}\t${a.text}`).join("\n");
  }
}
