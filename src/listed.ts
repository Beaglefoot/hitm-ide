// Which conversation the sidebar lists: the one whose panel was last active, the
// main conversation or a session open read-only. Focus moving to an editor keeps
// it; closing that panel falls back to the main conversation.

import * as vscode from "vscode";
import type { Entry, SideInfo, Snapshot } from "./core/types.ts";

/** What the sidebar reads from a conversation, and what its rows and cards do there. */
export interface Listed {
  readonly snapshot: Snapshot;
  readonly history: Entry[];
  /** The conversation's session and its side discussions' sessions: whose citations make the ticket list. */
  readonly sessions: Set<string>;
  /** Its side discussions, without their entries. */
  readonly sides: SideInfo[];
  /** The line above the lists naming the conversation. */
  readonly listTitle: string;
  /** Runs what a card sends, `/dec N …` or `/terms N …`, against this conversation's ledger. */
  run(text: string): Promise<void>;
  /** Scrolls to an entry; with side, to that side discussion's passage in it. */
  revealEntry(entryId: string, side?: number, note?: string): void;
  reveal(): void;
  openSide(id: number): void;
}

let last: Listed | undefined;

/** Fires when the conversation the sidebar lists changes, or a session open read-only changes. */
export const listedChanged = new vscode.EventEmitter<void>();

/** Fires whenever a conversation's panel takes the focus, the one listed again too: the sidebar shows the conversation (P96). */
export const conversationFocused = new vscode.EventEmitter<void>();

/** A panel became active: the sidebar lists its conversation from now on. */
export function activated(c: Listed): void {
  conversationFocused.fire();
  if (last === c) return;
  last = c;
  listedChanged.fire();
}

/** A panel closed: if the sidebar listed it, it goes back to the main conversation. */
export function closed(c: Listed): void {
  if (last !== c) return;
  last = undefined;
  listedChanged.fire();
}

/** The last active conversation, or undefined to mean the main one. */
export function lastActive(): Listed | undefined {
  return last;
}
