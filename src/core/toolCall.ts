// A tool call in full, for the row that expands under it: the command or the
// input, Claude's description, and what the tool returned. The panel does not keep
// these in its history: the live session holds the recent ones, and Claude Code's
// transcript has the rest.

import { diffCounts, inputDiff, patchDiff } from "./diff.ts";
import type { Entry, ToolDetail } from "./types.ts";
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

/**
 * What a call shows before its result: the command and description for Bash, a
 * diff worked out from the input for an edit or a write, the input for the rest.
 */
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
  const edit = inputDiff(tool, input);
  if (edit) return { tool, edit, running: true };
  return { tool, input: inputText(input), running: true };
}

/**
 * A call with its result filled in. `structured` is Claude Code's own result for
 * the tool (the SDK's tool_use_result); an edit's or a write's has the patch.
 */
export function withResult(call: ToolDetail, content: unknown, isError?: boolean, structured?: unknown): ToolDetail {
  const { running: _, ...rest } = call;
  const patch = call.edit && !isError ? patchDiff(call.tool, call.edit.file, structured) : undefined;
  return { ...rest, ...(patch ? { edit: patch } : {}), output: resultText(content).replace(ANSI, ""), ...(isError ? { failed: true } : {}) };
}

/** The lines a finished call added and removed, for its row: only from Claude Code's patch. */
export function rowCounts(detail: ToolDetail): Pick<Entry, "added" | "removed"> {
  if (!detail.edit || detail.edit.computed || detail.failed || detail.running) return {};
  return diffCounts(detail.edit);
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
        return withResult(call, b.content, b.is_error, m.tool_use_result);
      }
    }
  }
  return call;
}

/** What each finished call's row shows in a transcript: whether it failed, and the lines an edit changed. */
export function callRows(messages: TranscriptMessage[]): Map<string, Pick<Entry, "failed" | "added" | "removed">> {
  const tools = new Map<string, { name: string; file: string }>();
  const rows = new Map<string, Pick<Entry, "failed" | "added" | "removed">>();
  for (const m of messages) {
    const content = (m.message as { content?: unknown } | undefined)?.content;
    if (!Array.isArray(content)) continue;
    for (const b of content as Block[]) {
      if (m.type === "assistant" && b.type === "tool_use" && b.id && b.name) {
        const file = (b.input as { file_path?: unknown } | undefined)?.file_path;
        tools.set(b.id, { name: b.name, file: typeof file === "string" ? file : "" });
      } else if (m.type === "user" && b.type === "tool_result" && b.tool_use_id) {
        if (b.is_error) {
          rows.set(b.tool_use_id, { failed: true });
          continue;
        }
        const call = tools.get(b.tool_use_id);
        const patch = call && patchDiff(call.name, call.file, m.tool_use_result);
        if (patch) rows.set(b.tool_use_id, diffCounts(patch));
      }
    }
  }
  return rows;
}
