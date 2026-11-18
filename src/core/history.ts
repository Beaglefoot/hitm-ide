// The conversation as the panel saves it, and how its messages are numbered.

import type { Side } from "./side.ts";
import type { Attachment, Entry } from "./types.ts";

export interface Saved {
  sessionId: string;
  started: boolean;
  entries: Entry[];
  /** The number the next message gets. */
  next?: number;
  sides?: Side[];
  /** Side-discussion text waiting to go out with the next main message. */
  attachments?: Attachment[];
}

/** Only the user's messages are numbered; Claude cites a reply as "the answer to M2". */
export const numbered = (e: Entry) => e.kind === "user";

/**
 * Numbers the user's messages in order where they have no number yet. History
 * from when replies were numbered too is renumbered from M1.
 */
export function numberMessages(saved: Saved): void {
  if (saved.entries.some((e) => !numbered(e) && e.n !== undefined)) {
    for (const e of saved.entries) delete e.n;
    saved.next = 1;
  }
  let next = saved.next ?? 1;
  for (const e of saved.entries) {
    if (numbered(e) && e.n === undefined) e.n = next++;
    else if (e.n !== undefined) next = Math.max(next, e.n + 1);
  }
  saved.next = next;
}

/**
 * Puts entry in place of the one with its id, such as a reply that grew another
 * paragraph. False when there is none, so the entry is new.
 */
export function replaceEntry(entries: Entry[], entry: Entry): boolean {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].id !== entry.id) continue;
    entries[i] = entry;
    return true;
  }
  return false;
}
