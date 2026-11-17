// Up and Down in the composer step through what the user sent, like a shell's history.

import type { Entry } from "./types.ts";

/** What the user sent from this panel, oldest first: messages and slash commands, repeats in a row kept once. */
export function sentTexts(entries: Entry[]): string[] {
  const sent: string[] = [];
  for (const e of entries) {
    if (e.kind !== "user" && e.kind !== "command") continue;
    if (sent[sent.length - 1] !== e.text) sent.push(e.text);
  }
  return sent;
}

/** Where the composer is in the sent list: `at` is an index into it, or null while editing the draft. */
export interface Recall {
  at: number | null;
  /** What was in the composer before the first Up, given back by Down past the newest. */
  draft: string;
}

/**
 * One step: "up" to an older message, "down" to a newer one or back to the draft.
 * Returns the text to show and the new position, or undefined when there is nowhere to go.
 */
export function step(
  sent: string[], recall: Recall, dir: "up" | "down", current: string,
): { text: string; recall: Recall } | undefined {
  if (dir === "up") {
    const at = recall.at === null ? sent.length - 1 : recall.at - 1;
    if (at < 0) return undefined;
    const draft = recall.at === null ? current : recall.draft;
    return { text: sent[at], recall: { at, draft } };
  }
  if (recall.at === null) return undefined;
  if (recall.at + 1 < sent.length) return { text: sent[recall.at + 1], recall: { at: recall.at + 1, draft: recall.draft } };
  return { text: recall.draft, recall: { at: null, draft: "" } };
}
