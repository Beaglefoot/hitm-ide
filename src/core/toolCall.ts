// A tool call in full, for the row that expands under it: the command or the
// input, Claude's description, and what the tool returned. The panel does not keep
// these in its history: the live session holds the recent ones, and Claude Code's
// transcript has the rest.

import type { ToolDetail } from "./types.ts";
import type { TranscriptMessage } from "./transcript.ts";

type Block = { type?: string; id?: string; name?: string; input?: unknown; tool_use_id?: string; content?: unknown; is_error?: boolean; text?: string };

/** Colour and cursor codes some commands print even when not on a terminal. */
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;

/** The text a tool returned: a string, or text parts, with images as "[image]". */
export function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return (content as Block[])
    .map((p) => (p?.type === "text" ? String(p.text ?? "") : p?.type === "image" ? "[image]" : ""))
    .filter(Boolean)
    .join("\n");
}

/** A tool's input as plain text: one field a line, a value of several lines indented under its name. */
export function inputText(input: Record<string, unknown>): string {
  return Object.entries(input)
    .map(([key, value]) => {
      const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
      return text.includes("\n") ? `${key}:\n${text.replace(/^/gm, "  ")}` : `${key}: ${text}`;
    })
    .join("\n");
}

/** What a call shows before its result: the command and description for Bash, the input for the rest. */
export function describeCall(tool: string, input: Record<string, unknown>): ToolDetail {
  if (tool === "Bash" && typeof input.command === "string") {
    return {
      tool,
      command: input.command,
      ...(typeof input.description === "string" && input.description ? { description: input.description } : {}),
      ...(input.run_in_background === true ? { background: true } : {}),
      running: true,
    };
  }
  return { tool, input: inputText(input), running: true };
}

/** A call with its result filled in. */
export function withResult(call: ToolDetail, content: unknown, isError?: boolean): ToolDetail {
  const { running: _, ...rest } = call;
  return { ...rest, output: resultText(content).replace(ANSI, ""), ...(isError ? { failed: true } : {}) };
}

/** The call with this id in a transcript, with its result once there is one. */
export function findToolCall(messages: TranscriptMessage[], id: string): ToolDetail | undefined {
  let call: ToolDetail | undefined;
  for (const m of messages) {
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content as Block[]) {
      if (!call && b.type === "tool_use" && b.id === id && b.name) {
        call = describeCall(b.name, (b.input ?? {}) as Record<string, unknown>);
      } else if (call && b.type === "tool_result" && b.tool_use_id === id) {
        return withResult(call, b.content, b.is_error);
      }
    }
  }
  return call;
}

/** The ids of calls that failed in a transcript. */
export function failedCalls(messages: TranscriptMessage[]): Set<string> {
  const failed = new Set<string>();
  for (const m of messages) {
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (m.type !== "user" || !Array.isArray(content)) continue;
    for (const b of content as Block[]) if (b.type === "tool_result" && b.is_error && b.tool_use_id) failed.add(b.tool_use_id);
  }
  return failed;
}
