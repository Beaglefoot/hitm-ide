// Finds a tool call in full when its row is expanded: in a running session's
// recent calls, else in Claude Code's transcripts of the conversation's sessions.

import { loadSdk, type ClaudeSession } from "./core/session.ts";
import { findToolCall } from "./core/toolCall.ts";
import type { TranscriptMessage } from "./core/transcript.ts";
import type { ToolDetail } from "./core/types.ts";

/** How long a transcript read for one row serves the next: expanding a few rows in a row reads it once. */
const KEEP_MS = 30_000;
let lastRead: { sessionId: string; at: number; messages: TranscriptMessage[] } | undefined;

async function transcript(sessionId: string, cwd: string): Promise<TranscriptMessage[]> {
  if (lastRead?.sessionId === sessionId && Date.now() - lastRead.at < KEEP_MS) return lastRead.messages;
  const { getSessionMessages } = await loadSdk();
  const messages = (await getSessionMessages(sessionId, { dir: cwd }).catch(() => [])) as unknown as TranscriptMessage[];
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
