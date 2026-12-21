// Side discussions: what they carry, what they send to Claude, and what they cost.
// Free of VS Code, so tests run in Node.

import { messageGists, messageKey } from "./history.ts";
import type { Attachment, Entry, SideInfo, SideMode } from "./types.ts";

/** A side discussion as the panel saves it. */
export interface Side {
  id: number;
  anchorId: string;
  quote: string;
  mode: SideMode;
  status: "open" | "merged";
  sessionId: string;
  /** True once the side session has a transcript to resume. */
  started: boolean;
  entries: Entry[];
  /** The number the user's next message here gets: S1.M1 on (ADR 20261218-170605). */
  next?: number;
  /** The model picked for this side discussion from its top bar. */
  model?: string;
}

export function sideInfo(side: Side, withEntries = side.status === "merged"): SideInfo {
  const messages = side.entries.filter((e) => e.kind === "user" || e.kind === "assistant").length;
  return {
    id: side.id,
    anchorId: side.anchorId,
    quote: side.quote,
    mode: side.mode,
    status: side.status,
    messages,
    said: messageGists(side.entries),
    ...(withEntries ? { entries: side.entries } : {}),
  };
}

/** A rough token count: about four characters a token for English text. */
export function tokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function formatTokens(n: number): string {
  if (n < 1000) return `~${Math.max(10, Math.round(n / 10) * 10)}`;
  if (n < 100_000) return `~${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `~${Math.round(n / 1000)}k`;
}

function clip(text: string, max: number): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 1) + "…" : one;
}

/**
 * What a handoff gives a fresh session in place of the main transcript: each of
 * the user's messages with the start of its answer, then the reply the passage
 * was selected in, in full up to a limit.
 */
export function digest(main: Entry[], anchorId: string): string {
  const lines: string[] = [];
  let pending: Entry | undefined;
  const flush = (answer?: Entry) => {
    if (!pending) return;
    lines.push(`- M${pending.n ?? "?"}: ${clip(pending.text, 240)}${answer ? `\n  Answer: ${clip(answer.text, 240)}` : ""}`);
    pending = undefined;
  };
  for (const e of main) {
    if (e.kind === "user") {
      flush();
      pending = e;
    } else if (e.kind === "assistant" && pending) flush(e);
  }
  flush();
  const anchor = main.find((e) => e.id === anchorId);
  const source = anchor
    ? `\n\nThe ${anchor.kind === "user" ? "user's message" : "reply"} the passage was selected in:\n\n${anchor.text.slice(0, 6000)}`
    : "";
  return `The main discussion so far, as a digest (the user's messages and how each answer began):\n${lines.slice(-30).join("\n")}${source}`;
}

/**
 * The side discussion as plain text, for Merge and for the Bring back summary. With
 * the side discussion's id, each of the user's messages carries its number, [S1.M2],
 * so the main conversation can cite it.
 */
export function transcript(entries: Entry[], sideId?: number): string {
  const parts: string[] = [];
  for (const e of entries) {
    if (e.kind === "user") parts.push(`${sideId && e.n ? `[${messageKey(e.n, sideId)}] ` : ""}User: ${e.text}`);
    else if (e.kind === "assistant") parts.push(`Claude: ${e.text}`);
    else if (e.kind === "tool") parts.push(`(Claude used ${e.tool ?? "a tool"}: ${e.text})`);
    else if (e.kind === "command") parts.push(`(User ran ${e.text}${e.output ? `:\n${e.output}` : ""})`);
  }
  return parts.join("\n\n");
}

/** The first message a side session gets: the passage, then the user's question. */
export function firstMessage(side: Side, question: string, context?: string): string {
  const quote = side.quote.split("\n").map((l) => `> ${l}`).join("\n");
  return [
    context ? `${context}\n\n---\n` : "",
    `[Side discussion S${side.id}] The user selected this passage to discuss:\n\n${quote}\n\n`,
    question,
  ].join("");
}

/** Appended to the side session's system prompt. */
export function sidePrompt(side: Side, mainSessionId: string): string {
  return `
# This is side discussion S${side.id}

The user opened this read-only side discussion about a passage of the main
discussion. The main discussion does not see what is said here unless the user
brings it back.

- Do not edit files or run commands that change anything. Reading and searching
  are fine.
- Record decisions in the main discussion's ledger: \`dec -s ${mainSessionId} add …\`,
  and settle them with \`dec -s ${mainSessionId} N …\`. Cite them as [[D5]] as usual.
- Keep answers focused on the passage and the user's questions about it.
- The user's messages here are numbered S${side.id}.M1, S${side.id}.M2, and so on: the
  first is S${side.id}.M1, and each one after it comes as \`[S${side.id}.M2] text\`. Cite one as
  [[S${side.id}.M2]], and a message of the main discussion as [[M7]], as usual.
`.trim();
}

/**
 * Points every `dec` call in a shell command at the main session's ledger, unless
 * it already names a session. Claude Code sets CLAUDE_CODE_SESSION_ID to the
 * side session's own id, so a plain `dec add` would land in the wrong ledger.
 */
export function pointDecAt(command: string, mainSessionId: string): string {
  return command.replace(/(^|[;&|(]\s*|\n\s*)dec(?=\s|$)(?!\s+-s\b)/g, `$1dec -s ${mainSessionId}`);
}

/** How an attachment reads in the main message it goes out with. */
export function attachmentText(a: Attachment, side: Side | undefined): string {
  const about = side ? ` about «${clip(side.quote, 120)}»` : "";
  return a.kind === "summary"
    ? `[Summary of side discussion S${a.sideId}${about}]\n${a.text}`
    : `[Side discussion S${a.sideId}${about}, merged in full]\n${a.text}`;
}

export const SUMMARY_PROMPT = `Summarize this side discussion for the main discussion it branched from.
Give its conclusion and any decisions in a few short sentences, then open
questions if there are any. Plain text, no preamble.

`;
