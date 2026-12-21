// The conversation as the panel saves it, and how its messages are numbered.

import type { Side } from "./side.ts";
import type { Attachment, Entry, MessageGist } from "./types.ts";

export interface Saved {
  sessionId: string;
  started: boolean;
  entries: Entry[];
  /** The number the next message gets. */
  next?: number;
  sides?: Side[];
  /** Side-discussion text waiting to go out with the next main message. */
  attachments?: Attachment[];
  /** The model picked for this conversation from the top bar, such as `sonnet` or `default`. */
  model?: string;
}

/** Only the user's messages are numbered; Claude cites a reply as "the answer to M2". */
export const numbered = (e: Entry) => e.kind === "user";

/** A list of entries the panel numbers: the main conversation, or a side discussion. */
interface Numbered {
  entries: Entry[];
  /** The number the next message gets. */
  next?: number;
}

/**
 * Numbers the user's messages in order where they have no number yet, in the main
 * conversation and in each side discussion, which numbers its own from 1. History
 * from when replies were numbered too is renumbered from M1.
 */
export function numberMessages(saved: Saved): void {
  numberList(saved);
  for (const side of saved.sides ?? []) numberList(side);
}

function numberList(list: Numbered): void {
  if (list.entries.some((e) => !numbered(e) && e.n !== undefined)) {
    for (const e of list.entries) delete e.n;
    list.next = 1;
  }
  let next = list.next ?? 1;
  for (const e of list.entries) {
    if (numbered(e) && e.n === undefined) e.n = next++;
    else if (e.n !== undefined) next = Math.max(next, e.n + 1);
  }
  list.next = next;
}

/** Gives a new entry the list's next number, if it is a message the user wrote. */
export function numberEntry(list: Numbered, entry: Entry): void {
  if (!numbered(entry)) return;
  entry.n = list.next ?? 1;
  list.next = entry.n + 1;
}

/** ADR 20261218-170605: a message's key, M7 in the main conversation and S1.M3 in side discussion S1. */
export const messageKey = (n: number, side?: number): string => (side ? `S${side}.M${n}` : `M${n}`);

/** The number and side discussion of a message's key; undefined for anything else. */
export function parseMessageKey(key: string): { n: number; side?: number } | undefined {
  const m = /^(?:S(\d+)\.)?M(\d+)$/.exec(key);
  if (!m) return undefined;
  return m[1] ? { n: Number(m[2]), side: Number(m[1]) } : { n: Number(m[2]) };
}

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

/**
 * The user's numbered messages, each with the start of its answer: Claude's first
 * reply after it, before the next message. What a message's card shows in a panel
 * that does not have the entries.
 */
export function messageGists(entries: Entry[], max = 400): MessageGist[] {
  const out: MessageGist[] = [];
  let open: MessageGist | undefined;
  for (const e of entries) {
    if (e.kind === "user") {
      open = e.n === undefined ? undefined : { n: e.n, text: clip(e.text, max) };
      if (open) out.push(open);
    } else if (e.kind === "assistant" && open && open.answer === undefined) open.answer = clip(e.text, max);
  }
  return out;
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

/**
 * A conversation the panel kept when another took its place, so the session
 * picker can open it with its numbers, side discussions and outline labels.
 */
export interface Archived {
  sessionId: string;
  /** When it was put away, in milliseconds since the epoch. */
  at: number;
  /** Its side discussions' sessions, which the picker leaves out. */
  sides: string[];
}

/** Puts a conversation first in the archive index; the oldest beyond max are dropped. */
export function addArchived(index: Archived[], item: Archived, max: number): { index: Archived[]; dropped: string[] } {
  const rest = index.filter((a) => a.sessionId !== item.sessionId);
  const all = [item, ...rest];
  return { index: all.slice(0, max), dropped: all.slice(max).map((a) => a.sessionId) };
}

/** How recently a transcript must have changed for Continue to copy it rather than resume it. */
export const STILL_OPEN_MS = 5 * 60_000;

/**
 * Whether Continue should fork the session rather than resume it: its transcript
 * changed in the last few minutes, so a terminal may still have it open, and two
 * processes writing one transcript would garble it. A conversation the panel put
 * away itself is safe unless something wrote it after that.
 */
export function mustFork(lastModified: number, now: number, archivedAt?: number): boolean {
  if (now - lastModified > STILL_OPEN_MS) return false;
  return archivedAt === undefined || lastModified > archivedAt + 5_000;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function ago(then: number, now: number): string {
  const minutes = Math.floor((now - then) / 60_000);
  if (minutes < 1) return "just now";
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (minutes < 60) return say(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return say(hours, "hour");
  return say(Math.floor(hours / 24), "day");
}

/** A session's title for the picker, without the "[M1] " the panel puts before a message. */
export const sessionTitle = (title: string) => title.replace(/^\[M\d+\] /, "").trim() || "(no title)";
