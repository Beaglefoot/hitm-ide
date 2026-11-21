// What the conversation's copy buttons copy. A turn's replies are copied together:
// the text blocks Claude wrote between the user's message (or command) and the next
// one, with the tool calls between them left out. The buttons go under the last.

import type { Entry } from "./types.ts";

/** Each turn's reply ids, in order, keyed by the last of them, where the turn's buttons go. */
export function replyTurns(entries: readonly Entry[]): Map<string, string[]> {
  const turns = new Map<string, string[]>();
  let ids: string[] = [];
  const close = () => {
    if (ids.length) turns.set(ids[ids.length - 1], ids);
    ids = [];
  };
  for (const e of entries) {
    if (e.kind === "user" || e.kind === "command") close();
    else if (e.kind === "assistant") ids.push(e.id);
  }
  close();
  return turns;
}

/** The Markdown Claude wrote in a turn, references as typed, its blocks a blank line apart. */
export function turnMarkdown(replies: readonly Entry[]): string {
  return replies.map((e) => e.text.trim()).filter(Boolean).join("\n\n");
}

/** A code fence's code as copied: without the newline that ends its last line. */
export const fenceCode = (code: string) => code.replace(/\n$/, "");
