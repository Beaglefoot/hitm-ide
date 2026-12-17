// Go to origin (P41): the line a card shows when its item has no origin, and the
// note the panel shows where Go to origin lands, so the message is tied to the item.

import type { Origin } from "./types.ts";

/**
 * ADR 20261217-192329: the muted line a card shows above its buttons when its item
 * has no origin, in place of Go to origin, saying why, so there is nothing to guess.
 */
export const NO_ORIGIN = {
  term: "Origin not recorded: proposed before origins were kept, or outside a Claude Code session.",
  decision: "Origin not recorded: settled before origins were kept, or outside a Claude Code session.",
  ticket: "Origin not recorded: not cited in this project's sessions on this machine.",
} as const;

/**
 * ADR 20261217-192330: the note above the message Go to origin lands on, naming
 * what it is the origin of. FOUND is false when only the session is known, and the
 * session opens at its start.
 */
export function originNote(o: Origin, found: boolean): string {
  const what = o.of ? `Origin of ${o.of}` : "Origin";
  if (found) return what;
  const as = o.number !== undefined ? `Decided in this session as #${o.number}; the` : "The";
  return `${what}. ${as} message it was settled in was not recorded.`;
}
