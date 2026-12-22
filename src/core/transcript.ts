// Turns a Claude Code transcript, as the Agent SDK reads it back, into the entries
// the panel shows. For sessions the panel has no history of, such as ones run in
// the CLI: what the user typed, Claude's replies, and a line per tool call.
// Thinking, tool output and subagents' messages stay out; a tool call's output is
// read from the transcript again when its row is expanded.

import { toolSummary } from "./activity.ts";
import { callRows } from "./toolCall.ts";
import type { Entry } from "./types.ts";

/** The fields of the SDK's SessionMessage this reads; the rest of a transcript line comes along untyped. */
export interface TranscriptMessage {
  type: string;
  uuid: string;
  message?: unknown;
  parent_tool_use_id: string | null;
  isCompactSummary?: boolean;
  is_meta?: boolean;
  isMeta?: boolean;
  origin?: { kind?: string };
  /**
   * Claude Code's own result of the tool this message answers, as the SDK names it
   * on a live message. The SDK leaves it out of a transcript it reads back; the
   * extension adds it from the file (src/toolCalls.ts).
   */
  tool_use_result?: unknown;
}

export interface Transcript {
  entries: Entry[];
  /** The number the next message would get. */
  next: number;
  /**
   * Each message's uuid to the entry that shows it, or to the last one before it
   * when it shows as nothing (a tool result, thinking): where "at a message" lands.
   */
  anchors: Map<string, string>;
}

type Block = { type?: string; text?: string; id?: string; name?: string; input?: unknown };

const tag = (text: string, name: string) => text.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1];
const REMINDER = /<system-reminder>[\s\S]*?<\/system-reminder>/g;
/** The panel sends a message as "[M7] text", so Claude can cite it. */
const NUMBERED = /^\[M(\d+)\] /;
/** And one in side discussion S1 as "[S1.M3] text" (ADR 20261218-170605): shown without it, numbered in order. */
const SIDE_NUMBERED = /^\[S\d+\.M\d+\] /;

/** What the user's side of the transcript says: plain text, or text blocks. */
function userText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const blocks = content as Block[];
  // Tool results are Claude's tools answering, not the user.
  if (blocks.some((b) => b.type === "tool_result")) return undefined;
  const parts = blocks.map((b) => (b.type === "text" ? (b.text ?? "") : b.type === "image" ? "[image]" : ""));
  return parts.filter(Boolean).join("\n\n");
}

export function transcriptEntries(messages: TranscriptMessage[]): Transcript {
  const entries: Entry[] = [];
  const anchors = new Map<string, string>();
  let next = 1;
  const last = () => entries[entries.length - 1];
  const add = (e: Entry) => {
    entries.push(e);
    return e;
  };

  // The panel numbers every message it sends; without numbers, Claude wrote with no markup instructions.
  const fromPanel = messages.some((m) => {
    const content = (m.message as { content?: unknown } | undefined)?.content;
    return m.type === "user" && typeof content === "string" && NUMBERED.test(content);
  });
  const plain = fromPanel ? {} : { unmarked: true as const };

  for (const m of messages) {
    if (m.parent_tool_use_id) continue;
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (m.type === "assistant" && Array.isArray(content)) {
      let texts = 0;
      for (const b of content as Block[]) {
        if (b.type === "text" && b.text?.trim()) {
          add({ id: texts ? `${m.uuid}:${texts}` : m.uuid, kind: "assistant", text: b.text, ...plain });
          texts++;
        } else if (b.type === "tool_use" && b.id && b.name) {
          add({ id: b.id, kind: "tool", tool: b.name, text: toolSummary(b.name, (b.input ?? {}) as Record<string, unknown>) });
        }
      }
    } else if (m.type === "user" && !m.isMeta && !m.is_meta) {
      userEntry(m, content);
    }
    const at = last();
    if (at) anchors.set(m.uuid, at.id);
  }
  const rows = callRows(messages);
  for (const e of entries) if (e.kind === "tool") Object.assign(e, rows.get(e.id));
  return { entries, next, anchors };

  function userEntry(m: TranscriptMessage, content: unknown): void {
    if (m.isCompactSummary) {
      add({ id: m.uuid, kind: "status", text: "The conversation was compacted here: Claude went on from a summary of what came before." });
      return;
    }
    const raw = userText(content);
    if (raw === undefined) return;
    const text = raw.replace(REMINDER, "").trim();
    if (!text) return;
    if (m.origin?.kind === "task-notification" || text.startsWith("<task-notification>")) {
      add({ id: m.uuid, kind: "status", text: tag(text, "summary") ?? "A background task finished." });
      return;
    }
    if (text.startsWith("[Request interrupted by user")) {
      add({ id: m.uuid, kind: "status", text: "Stopped by the user." });
      return;
    }
    // A slash command, or a shell command typed with `!`.
    const name = tag(text, "command-name");
    const shell = tag(text, "bash-input");
    if (name !== undefined || shell !== undefined) {
      const args = tag(text, "command-args")?.trim();
      add({ id: m.uuid, kind: "command", text: shell !== undefined ? `! ${shell}` : `${name}${args ? ` ${args}` : ""}` });
      return;
    }
    // What a command printed comes as a message of its own, after the command.
    const output = tag(text, "local-command-stdout") ?? tag(text, "bash-stdout");
    if (output !== undefined || text.startsWith("<local-command-") || text.startsWith("<bash-")) {
      const prev = last();
      const out = (output ?? tag(text, "local-command-stderr") ?? tag(text, "bash-stderr") ?? "").trim();
      if (prev?.kind === "command" && out) prev.output = prev.output ? `${prev.output}\n${out}` : out;
      return;
    }
    const numbered = text.match(NUMBERED);
    const n = numbered ? Number(numbered[1]) : next;
    next = Math.max(next, n + 1);
    const said = numbered ? text.slice(numbered[0].length) : text.replace(SIDE_NUMBERED, "");
    add({ id: m.uuid, kind: "user", text: said, n, ...plain });
  }
}

/**
 * ADR 20261217-192330: where decision N of the session's ledger was settled, for an old ADR that names
 * only its session and number (P41): the user's message before Claude's last
 * `dec N <answer>`, or the user's own `/dec N <answer>`. Undefined when neither is
 * in the transcript, such as a decision added already settled.
 */
export function settledAt(messages: TranscriptMessage[], n: number): string | undefined {
  const { entries, anchors } = transcriptEntries(messages);
  const byId = new Map(entries.map((e) => [e.id, e]));
  // `dec N <answer>` where a command starts, as a path or not; text a heredoc feeds a command is not one.
  const settles = new RegExp(`(?:^|&&|\\|\\||[;|(])\\s*(?:[\\w.~-]*/)*dec\\s+${n}\\s+(?!-)\\S`, "m");
  const heredocs = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g;
  const typed = new RegExp(`^/dec\\s+${n}\\s+\\S`);
  let user: string | undefined;
  let found: string | undefined;
  for (const m of messages) {
    if (m.parent_tool_use_id) continue;
    const shown = byId.get(anchors.get(m.uuid) ?? "");
    if (shown?.id === m.uuid && (shown.kind === "user" || shown.kind === "command")) {
      user = m.uuid;
      if (shown.kind === "command" && typed.test(shown.text)) found = m.uuid;
    }
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (m.type !== "assistant" || !Array.isArray(content)) continue;
    for (const b of content as Block[]) {
      const command = (b.input as { command?: unknown } | undefined)?.command;
      if (b.type === "tool_use" && typeof command === "string" && settles.test(command.replace(heredocs, "$3")) && user) found = user;
    }
  }
  return found;
}

/**
 * Where a side discussion forked from a session open read-only starts, for a
 * passage in ENTRY: the last message of the session's own thread before the
 * user's next message, so Claude has read the whole turn the passage is in and
 * nothing after it. Undefined means the whole session: no message of the user's
 * follows, or the transcript has no message under that entry's id (history the
 * panel kept from before it sent messages under their entries' ids).
 */
export function forkPointAfter(entries: Entry[], entryId: string, messages: TranscriptMessage[]): string | undefined {
  const at = entries.findIndex((e) => e.id === entryId);
  if (at < 0) return undefined;
  const next = entries.slice(at + 1).find((e) => e.kind === "user");
  if (!next) return undefined;
  const j = messages.findIndex((m) => m.uuid === next.id);
  for (let k = j - 1; k >= 0; k--) if (!messages[k].parent_tool_use_id) return messages[k].uuid;
  return undefined;
}
