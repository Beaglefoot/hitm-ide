// Finds a tool call in full when its row is expanded: in a running session's
// recent calls, else in Claude Code's transcripts of the conversation's sessions.

import { readFile } from "node:fs/promises";
import { sessionMessages, transcriptFile } from "./core/originArchive.ts";
import type { ClaudeSession } from "./core/session.ts";
import { findToolCall } from "./core/toolCall.ts";
import type { TranscriptMessage } from "./core/transcript.ts";
import type { ToolDetail } from "./core/types.ts";

/** How long a transcript read for one row serves the next: expanding a few rows in a row reads it once. */
const KEEP_MS = 30_000;
let lastRead: { sessionId: string; at: number; messages: TranscriptMessage[] } | undefined;

/**
 * Gives each message of a transcript the SDK read back the result Claude Code kept
 * for an edit or a write (its patch), which the SDK leaves out: read from the file.
 */
export async function withEditResults(messages: TranscriptMessage[], sessionId: string, cwd: string): Promise<TranscriptMessage[]> {
  const file = await transcriptFile(sessionId, cwd);
  const text = file ? await readFile(file, "utf8").catch(() => "") : "";
  const results = new Map<string, unknown>();
  for (const line of text.split("\n")) {
    if (!line.includes('"structuredPatch"')) continue;
    try {
      const m = JSON.parse(line) as { uuid?: string; toolUseResult?: unknown };
      if (m.uuid && m.toolUseResult) results.set(m.uuid, m.toolUseResult);
    } catch {
      // A line cut short while Claude Code writes it.
    }
  }
  if (!results.size) return messages;
  return messages.map((m) => (results.has(m.uuid) ? { ...m, tool_use_result: results.get(m.uuid) } : m));
}

/** A session's transcript, Claude Code's or the archived copy, with the results of its edits and writes. */
export async function readTranscript(sessionId: string, cwd: string): Promise<TranscriptMessage[]> {
  const messages = (await sessionMessages(sessionId, cwd)) as unknown as TranscriptMessage[];
  return messages.length ? withEditResults(messages, sessionId, cwd) : messages;
}

async function transcript(sessionId: string, cwd: string): Promise<TranscriptMessage[]> {
  if (lastRead?.sessionId === sessionId && Date.now() - lastRead.at < KEEP_MS) return lastRead.messages;
  const messages = await readTranscript(sessionId, cwd);
  lastRead = { sessionId, at: Date.now(), messages };
  return messages;
}

/**
 * The call with this id: from a live session first, whose transcript may not have
 * the result yet, then from each session's transcript (a side discussion's calls
 * are in its own). Null when none has it.
 */
export async function toolCall(id: string, cwd: string, sessionIds: Iterable<string>, live: (ClaudeSession | undefined)[] = []): Promise<ToolDetail | null> {
  for (const s of live) {
    const found = s?.toolCall(id);
    if (found) return found;
  }
  for (const sessionId of sessionIds) {
    const found = findToolCall(await transcript(sessionId, cwd), id);
    if (!found) continue;
    // No live session has it, so a call with no result is not running here.
    if (found.running) {
      const { running: _, ...rest } = found;
      return { ...rest, unfinished: true };
    }
    return found;
  }
  return null;
}
