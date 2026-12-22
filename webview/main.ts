// The page both panels load. In the main conversation it renders entries, hover
// cards and diagrams, and lets the user start side discussions from a selection.
// In a side discussion it shows the passage and the Bring back and Merge buttons.

import mermaid from "mermaid";
import { splitMarked } from "../src/core/diagram.ts";
import { findPassage } from "../src/core/passage.ts";
import { proposable } from "../src/core/proposeTerm.ts";
import { sentTexts, step, type Recall } from "../src/core/recall.ts";
import { stopsTurn } from "../src/core/stopKey.ts";
import {
  applyCompletion, commandCompletions, listStep, mergeCompletions, refCompletions, triggerAt,
  type CommandInfo, type Completion, type Trigger,
} from "../src/core/complete.ts";
import { DocumentIndex } from "../src/core/documents.ts";
import { messageGists, messageKey, parseMessageKey } from "../src/core/history.ts";
import { createMarkup, missingSelector, recordOnlyKeys, unconfirmedSelector, type Known, type Markup } from "../src/core/markup.ts";
import { createCodeHighlighter, type CodeHighlighter } from "../src/core/highlight.ts";
import { fenceCode, replyTurns, turnMarkdown } from "../src/core/copy.ts";
import { sessionLink } from "../src/core/links.ts";
import { diffHtml, fileLanguage } from "../src/core/diff.ts";
import { MEASURED } from "../src/core/hoverCard.ts";
import type { EditorTheme } from "../src/core/theme.ts";
import { applyTermColours, decisionCard, termKey, documentCard, escapeHtml, excerpt, hintCard, missingDocumentCard, retiredCard, sideCard, termCard } from "./cards.ts";
import { Hover, HOVER_DELAY } from "./hover.ts";
import { icons, type IconName } from "./icons.ts";
import { ticketCardHtml } from "./ticketCard.ts";
import { neighbours, type GraphTicket } from "../src/core/tickets.ts";
import type {
  Activity, Attachment, Costs, Entry, FromWebview, MarkupSettings, MessageGist, SideInfo, Snapshot, TermEntry, TicketCard, ToolDetail, ToWebview,
  View,
} from "../src/core/types.ts";

interface PageState {
  draft?: string;
  /** Set in a side panel, so VS Code can restore it after a restart. */
  sideId?: number;
  /** And the session open read-only it forked from, which holds its state (P42). */
  of?: string;
  sessionId?: string;
}

declare function acquireVsCodeApi(): {
  postMessage(message: FromWebview): void;
  getState(): PageState | undefined;
  setState(state: PageState): void;
};

const vscode = acquireVsCodeApi();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = $<HTMLElement>("log");
const bar = $<HTMLElement>("bar");
const sidebar = $<HTMLElement>("sidebar");
const attachmentsEl = $<HTMLElement>("attachments");
const card = $<HTMLDivElement>("card");
const input = $<HTMLTextAreaElement>("input");
/** Behind the text box: its text with the references marked, so they show as references while typed. */
const inputMarks = $<HTMLElement>("input-marks");
const composer = $<HTMLFormElement>("composer");
const stop = $<HTMLButtonElement>("stop");
const discussButton = $<HTMLButtonElement>("discuss");

let view: View = { kind: "main" };
let entries: Entry[] = [];
let snapshot: Snapshot = { sessionId: "", project: "", terms: [], decisions: [] };
let settings: MarkupSettings = { ticketUrl: "", ticketPrefixes: [] };
/** Colours code fences once Shiki has loaded, the editor's theme has come and the fence's grammar is in. */
let highlighter: CodeHighlighter | undefined;
let editorTheme: EditorTheme | null = null;

/**
 * Tells the extension the colours and font this page's cards are drawn with, as
 * VS Code gives them to it, so the editor's hover cards draw the same buttons and
 * badges (P85). Sent when they change: VS Code sets them on the page's root.
 */
let lookSent = "";
function reportLook(): void {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(`--vscode-${name}`).trim();
  const look = {
    background: get("button-background"),
    foreground: get("button-foreground"),
    secondaryBackground: get("button-secondaryBackground"),
    secondaryForeground: get("button-secondaryForeground"),
    muted: get("descriptionForeground"),
    font: get("font-family"),
  };
  if (Object.values(look).some((v) => !v)) return;
  // The labels' widths in this font, so the images fit them as the panel's buttons and badges do.
  const ctx = document.createElement("canvas").getContext("2d");
  const widths: Record<string, number> = {};
  for (const [size, label] of MEASURED) {
    if (!ctx) break;
    ctx.font = `${size}px ${look.font}`;
    widths[`${size}:${label}`] = Math.ceil(ctx.measureText(label).width);
  }
  const sent = JSON.stringify({ ...look, widths });
  if (sent === lookSent) return;
  lookSent = sent;
  vscode.postMessage({ type: "cardLook", look: { ...look, widths } });
}
new MutationObserver(() => reportLook()).observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
reportLook();
const colourCode = (code: string, lang: string) => highlighter?.highlight(code, lang) ?? "";
let markup: Markup = createMarkup(settings, colourCode);
/** The keys that are tickets only through their record, as the markup was last made with. */
let byRecord = "";

/** Makes the markup again from the settings and the records' keys. */
function remakeMarkup(): void {
  byRecord = recordOnlyKeys(tickets.keys(), settings).join(" ");
  markup = createMarkup({ ...settings, recorded: new Set(tickets.keys()) }, colourCode);
}
let sides: SideInfo[] = [];
/** In a side panel: the main conversation's messages, for [[M7]] (ADR 20261218-170606). */
let mainMessages: MessageGist[] = [];
let attachments: Attachment[] = [];
let costs: Costs = {};
/** What is known about each ticket, from the project's ticket records. */
let tickets = new Map<string, TicketCard>();
/** P41: the note Go to origin last put up, and the entry it is above (none: the start); see placeOriginNote. */
let shownNote: { text: string; entryId: string } | undefined;
let fetchCost = "";
/**
 * Marks references to items that do not exist as errors, wherever they are
 * rendered: one rule, rewritten when messages, terms, decisions, side discussions
 * or ticket records change, so earlier mentions follow without a redraw.
 */
const missingStyle = document.head.appendChild(document.createElement("style"));

function markMissing(): void {
  const known: Known = {
    term: snapshot.terms.map((t) => `T${t.id}`),
    decision: snapshot.decisions.map((d) => `D${d.id}`),
    message: [...messages().keys()],
    side: sides.map((s) => `S${s.id}`),
  };
  const missingTickets = Array.from(tickets.values()).filter((t) => t.missing).map((t) => t.key);
  const selector = missingSelector(known, missingTickets);
  // A bare #12 is an issue only once the host says it exists; until then it reads as text.
  const confirmed = Array.from(tickets.values()).filter((t) => !t.missing && (t.fetched || t.title)).map((t) => t.key);
  const unconfirmed = unconfirmedSelector(confirmed);
  missingStyle.textContent = `${selector} {
  color: var(--error);
  text-decoration: underline wavy var(--error);
  text-underline-offset: 3px;
}
#input-marks :is(${selector}) { background: none; box-shadow: none; }
:is(${unconfirmed}) { color: inherit; font-weight: inherit; pointer-events: none; }
#input-marks :is(${unconfirmed}) { background: none; box-shadow: none; }`;
}
let working: string | null = null;
/** The model the session runs on, for the top bar; null until the panel says. */
let model: { id: string; name: string } | null = null;
let busy = false;
/** What the session has going on, for the activity spinner. */
let activity: Activity[] = [];
let thinking = false;
/** Tool calls in full, as the extension sent them for expanded rows; null when it had none. */
const toolDetails = new Map<string, ToolDetail | null>();
/** The rows the user expanded, kept open when the conversation is drawn again. */
const openTools = new Set<string>();

const isSide = () => view.kind === "side";
const thisSide = () => (view.kind === "side" ? view.side : undefined);
/** A session opened read-only from the picker. */
const thisSession = () => (view.kind === "session" ? view.session : undefined);

/** ADR 20261218-170605: this panel's message N, M7 in the main conversation, S1.M7 in side discussion S1. */
const ownKey = (n: number) => messageKey(n, thisSide()?.id);
/** True when this panel shows the message: scrolled to here, not opened elsewhere. */
const isOwn = (key: string) => {
  const at = parseMessageKey(key);
  return !!at && at.side === thisSide()?.id;
};

/**
 * Every message this panel can cite, by key, oldest first and this panel's own last:
 * in the main conversation its M7 and the side discussions' S1.M3; in a side panel
 * the main conversation's M7, the other side discussions' and its own.
 */
function messages(): Map<string, MessageGist> {
  const out = new Map<string, MessageGist>();
  if (isSide()) for (const g of mainMessages) out.set(messageKey(g.n), g);
  for (const s of sides) if (s.id !== thisSide()?.id) for (const g of s.said ?? []) out.set(messageKey(g.n, s.id), g);
  for (const g of messageGists(entries)) out.set(ownKey(g.n), g);
  return out;
}

function saveState(): void {
  vscode.setState({
    draft: input.value,
    ...(thisSide() ? { sideId: thisSide()!.id } : {}),
    ...(view.kind === "side" && view.of ? { of: view.of } : {}),
    ...(thisSession() ? { sessionId: thisSession()!.id } : {}),
  });
}

/** Names the extension has checked: the path to open, or null when there is no such file. */
const files = new Map<string, string | null>();
const asked = new Set<string>();

/** Turns names that are files into links, and asks the extension about new names. */
function linkFiles(root: HTMLElement): void {
  const unknown: string[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(".maybe-file"))) {
    const name = el.dataset.key ?? "";
    if (!files.has(name)) {
      if (!asked.has(name)) {
        asked.add(name);
        unknown.push(name);
      }
      continue;
    }
    const path = files.get(name);
    if (path) {
      el.className = "ref ref-path";
      el.dataset.kind = "path";
      el.dataset.key = path;
      el.tabIndex = 0;
    } else el.classList.remove("maybe-file");
  }
  if (unknown.length) vscode.postMessage({ type: "resolveFiles", names: unknown });
}

/** Every diagram type keeps its natural size in the SVG, so the page can show it fitted or at full size. */
const naturalSize = Object.fromEntries(
  ["flowchart", "sequence", "gantt", "journey", "timeline", "class", "state", "er", "pie", "quadrantChart",
    "xyChart", "requirement", "architecture", "mindmap", "kanban", "gitGraph", "sankey", "packet", "block", "radar"]
    .map((k) => [k, { useMaxWidth: false }]),
);

const dark = () => document.body.classList.contains("vscode-dark") || document.body.classList.contains("vscode-high-contrast");
mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark() ? "dark" : "default", ...naturalSize });


// --- entries -------------------------------------------------------------------

function sideRef(s: SideInfo): string {
  return `<span class="ref ref-side" data-kind="side" data-key="S${s.id}" tabindex="0">S${s.id}</span>`;
}

/**
 * Marks the passage a side discussion is about, one mark per text node it covers, so
 * a passage that crosses links, code or paragraphs is marked too. Hovering a mark
 * shows the side discussion's card; clicking it opens the side discussion.
 */
function highlight(el: HTMLElement, quote: string, id: number): boolean {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.parentElement?.closest(".msg-n, .copy, .mermaid, details.attached")) nodes.push(node as Text);
  }
  const found = findPassage(nodes.map((n) => n.data), quote);
  if (!found) return false;
  for (let i = found.start.node; i <= found.end.node; i++) {
    const node = nodes[i];
    const from = i === found.start.node ? found.start.offset : 0;
    const to = i === found.end.node ? found.end.offset : node.length;
    // Whitespace between blocks (list items, table cells) is left alone.
    if (!node.data.slice(from, to).trim()) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const mark = document.createElement("mark");
    mark.className = "side-anchor";
    mark.dataset.side = String(id);
    mark.dataset.kind = "side";
    mark.dataset.key = `S${id}`;
    range.surroundContents(mark);
  }
  return true;
}

/** An entry as drawn; in SIDE, an entry of that merged side discussion, folded in the main one. */
function entryElement(entry: Entry, side?: number): HTMLElement {
  const el = document.createElement("article");
  el.className = `entry ${entry.kind}`;
  el.dataset.id = entry.id;
  if (entry.n !== undefined && !side) el.id = `m${entry.n}`;
  if (entry.kind === "tool") {
    if (entry.failed) el.classList.add("failed");
    const d = document.createElement("details");
    d.className = "tool-call";
    d.dataset.id = entry.id;
    d.open = openTools.has(entry.id);
    const counts = [entry.added ? `<span class="added">+${entry.added}</span>` : "", entry.removed ? `<span class="removed">−${entry.removed}</span>` : ""]
      .filter(Boolean)
      .join(" ");
    d.innerHTML =
      `<summary${entry.failed ? ` title="Failed"` : ""}${counts ? ` class="counted"` : ""}><span class="tool-name">${escapeHtml(entry.tool ?? "tool")}</span> ` +
      `<code>${escapeHtml(entry.text)}</code>${counts ? ` <span class="diff-counts">${counts}</span>` : ""}</summary><div class="tool-detail"></div>`;
    if (d.open) fillToolCall(d);
    el.append(d);
  } else if (entry.kind === "command") {
    el.innerHTML = `<code class="command-line">${escapeHtml(entry.text)}</code>`;
    if (entry.output) {
      const pre = document.createElement("pre");
      pre.textContent = entry.output;
      el.append(pre);
    }
  } else if (entry.kind === "error" || entry.kind === "status") {
    el.textContent = entry.text;
  } else {
    // Term words are found by spelling everywhere, as the editor finds them; near matches are hinted at only in the user's messages.
    const user = entry.kind === "user";
    el.innerHTML = markup.render(entry.text, snapshot, { plain: entry.unmarked, hints: user });
  }
  if (entry.kind === "user") el.prepend(copyButton("copy", "message", "Copy this message as typed", entry.id));
  // ADR 20261216-144053: a link that opens this message from anywhere; a side discussion's open from its own panel only.
  if (entry.kind === "user" && !isSide()) el.prepend(copyButton("link", "link", "Copy a link to this message, which opens it from any app", entry.id));
  if (entry.n !== undefined) {
    const key = side ? messageKey(entry.n, side) : ownKey(entry.n);
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "msg-n";
    badge.dataset.key = key;
    badge.title = `Cite ${key} in your message`;
    badge.textContent = key;
    el.prepend(badge);
  }
  for (const a of entry.attached ?? []) {
    const d = document.createElement("details");
    d.className = "attached";
    d.innerHTML = `<summary>with ${sideRef({ id: a.sideId } as SideInfo)} ${a.kind === "summary" ? "summary" : "merged in full"}</summary>`;
    const body = document.createElement("div");
    body.innerHTML = markup.render(a.text, snapshot);
    d.append(body);
    el.append(d);
  }
  if (!isSide()) {
    const anchored = sides.filter((x) => x.anchorId === entry.id);
    // All passages first, so one side's chip is never taken for another's passage.
    for (const s of anchored) highlight(el, s.quote, s.id);
    for (const s of anchored) {
      const chip = document.createElement("div");
      chip.className = "side-chip";
      chip.innerHTML = `${sideRef(s)} side discussion about «${escapeHtml(excerpt(s.quote, 60))}» · ${s.status === "merged" ? "merged" : `${s.messages} messages`}`;
      el.append(chip);
      if (s.status === "merged" && s.entries?.length) {
        const d = document.createElement("details");
        d.className = "side-merged";
        d.innerHTML = `<summary>S${s.id}, merged: ${s.entries.filter((e) => e.kind !== "tool").length} messages</summary>`;
        for (const e of s.entries) d.append(entryElement(e, s.id));
        el.append(d);
      }
    }
  }
  return el;
}

/** A fence of the given language around code, longer than any run of backticks in it. */
function fence(code: string, lang: string): string {
  const ticks = "`".repeat(Math.max(3, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length + 1)));
  return `${ticks}${lang}\n${code}\n${ticks}`;
}

const note = (text: string) => `<p class="tool-note">${escapeHtml(text)}</p>`;

/** What an edit or a write changes: a new file as its code, the rest as a diff. */
function editHtml(d: ToolDetail): string {
  const edit = d.edit!;
  if (edit.content !== undefined) {
    const lead = edit.created ? "New file." : d.running ? "To write:" : "Written:";
    return note(lead) + `<div class="tool-file">${markup.render(fence(edit.content.replace(/\n$/, ""), fileLanguage(edit.file)), snapshot)}</div>`;
  }
  const { html, plain } = diffHtml(edit, colourCode);
  const lead = edit.computed && !d.running && !d.failed ? note("Claude Code's patch is missing: the edit's own text, without line numbers.") : "";
  return lead + `<pre class="diff${plain ? " plain" : ""}"><span class="diff-lines">${html}</span></pre>`;
}

/** What an expanded tool row shows: the command and its description, a diff, or the input, then the output. */
function toolDetailHtml(d: ToolDetail | null | undefined): string {
  if (d === undefined) return note("Loading…");
  if (d === null) return note("Claude Code's transcript no longer has this call.");
  if (d.edit) {
    const html = editHtml(d);
    if (d.running) return html + note("Not applied yet.");
    if (d.unfinished) return html + note("The transcript has no result for this call: it was stopped, or it is running in another process.");
    // A done edit's result only says the file was changed; a failed one says why.
    if (!d.failed) return html;
    return html + note("Failed:") + (d.output?.trim() ? `<pre class="tool-output">${escapeHtml(d.output.replace(/\n+$/, ""))}</pre>` : "");
  }
  let html = "";
  if (d.command !== undefined) {
    if (d.description) html += `<p class="tool-description">${escapeHtml(d.description)}</p>`;
    html += markup.render(fence(d.command, "sh"), snapshot);
  } else if (d.input) html += `<pre class="tool-input">${escapeHtml(d.input)}</pre>`;
  if (d.running) return html + note(d.background ? "Starting in the background…" : "Still running: the output shows once it finishes.");
  if (d.unfinished) return html + note("The transcript has no result for this call: it was stopped, or it is running in another process.");
  if (d.background) html += note("Runs in the background. Below is what Claude Code said on starting it; Claude reads the output from there.");
  if (d.failed) html += note("Failed:");
  html += d.output?.trim() ? `<pre class="tool-output">${escapeHtml(d.output.replace(/\n+$/, ""))}</pre>` : note("No output.");
  return html;
}

/** Fills an expanded tool row, asking the extension for the call the first time. */
function fillToolCall(d: HTMLDetailsElement): void {
  const id = d.dataset.id ?? "";
  const body = d.querySelector<HTMLElement>(".tool-detail");
  if (!body) return;
  if (!toolDetails.has(id)) vscode.postMessage({ type: "toolCall", id });
  body.innerHTML = toolDetailHtml(toolDetails.get(id));
  addFenceCopy(body);
}

// --- copy buttons ----------------------------------------------------------------

function copyButton(icon: IconName, kind: string, title: string, ids = ""): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "copy";
  b.innerHTML = icons[icon];
  b.dataset.icon = icon;
  b.title = title;
  b.setAttribute("aria-label", title);
  b.dataset.copy = kind;
  if (ids) b.dataset.ids = ids;
  return b;
}

/** Fence buttons under root, and each turn's pair under its last reply in the whole conversation. */
function addCopyButtons(root: HTMLElement): void {
  addFenceCopy(root);
  placeReplyCopy();
}

/** A button in each code fence's corner, outside the box that scrolls sideways. */
function addFenceCopy(root: HTMLElement): void {
  for (const pre of Array.from(root.querySelectorAll<HTMLElement>("pre:has(> code)"))) {
    if (pre.parentElement?.classList.contains("fence") || pre.closest(".mermaid")) continue;
    const box = document.createElement("div");
    box.className = "fence";
    pre.replaceWith(box);
    box.append(pre, copyButton("copy", "fence", "Copy the code"));
  }
}

/** Every conversation shown: this one's entries, and each merged side discussion's. */
const shownEntries = (): Entry[][] => [entries, ...sides.map((s) => s.entries ?? [])];

/**
 * Puts Markdown and Text under each turn's last reply, and takes them from a reply
 * that is no longer last, as a turn grows.
 */
function placeReplyCopy(): void {
  const turns = new Map<string, string[]>();
  for (const list of shownEntries()) for (const [id, ids] of replyTurns(list)) turns.set(id, ids);
  for (const el of Array.from(log.querySelectorAll<HTMLElement>("article.entry.assistant"))) {
    const ids = turns.get(el.dataset.id ?? "");
    let row = el.querySelector<HTMLElement>(":scope > .reply-copy");
    if (!ids) {
      row?.remove();
      continue;
    }
    if (!row) {
      row = document.createElement("div");
      row.className = "reply-copy";
      el.insertBefore(row, el.querySelector(":scope > .side-chip, :scope > .side-merged"));
    }
    const joined = ids.join(" ");
    if (row.dataset.ids === joined) continue;
    row.dataset.ids = joined;
    const what = ids.length > 1 ? "this turn's replies" : "this reply";
    row.replaceChildren(
      copyButton("copy", "text", `Copy ${what} as plain text, as the panel shows it`, joined),
      copyButton("markdown", "markdown", `Copy ${what} as Markdown, as Claude wrote it`, joined),
    );
  }
}

function entryById(id: string): Entry | undefined {
  for (const list of shownEntries()) {
    const e = list.find((x) => x.id === id);
    if (e) return e;
  }
}

/**
 * The text the panel shows for these replies: without buttons, badges and side
 * discussion chips, a diagram as its source, list items with their bullets or
 * numbers. Read from a laid-out copy, since only laid-out text keeps its line breaks.
 */
function plainText(articles: HTMLElement[]): string {
  const scratch = document.createElement("div");
  scratch.className = "copy-scratch";
  for (const article of articles) {
    const el = article.cloneNode(true) as HTMLElement;
    for (const x of Array.from(el.querySelectorAll(".copy, .reply-copy, .msg-n, .side-chip, .side-merged, .diagram-hint, details.attached"))) x.remove();
    for (const d of Array.from(el.querySelectorAll<HTMLElement>(".mermaid"))) {
      const pre = document.createElement("pre");
      pre.textContent = d.dataset.src ?? "";
      d.replaceWith(pre);
    }
    for (const list of Array.from(el.querySelectorAll<HTMLOListElement | HTMLUListElement>("ol, ul"))) {
      let n = list instanceof HTMLOListElement ? list.start : 0;
      for (const li of Array.from(list.children)) if (li instanceof HTMLLIElement) li.prepend(n ? `${n++}. ` : "- ");
    }
    scratch.append(el);
  }
  document.body.append(scratch);
  const parts = Array.from(scratch.children, (el) => (el as HTMLElement).innerText.trim());
  scratch.remove();
  return parts.filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n");
}

function copy(button: HTMLElement): void {
  const ids = (button.dataset.ids ?? "").split(" ").filter(Boolean);
  let text = "";
  if (button.dataset.copy === "fence") text = fenceCode(button.parentElement?.querySelector("code")?.textContent ?? "");
  else if (button.dataset.copy === "message") text = entryById(ids[0])?.text ?? "";
  else if (button.dataset.copy === "link") text = sessionLink(thisSession()?.id ?? snapshot.sessionId, ids[0]);
  else if (button.dataset.copy === "markdown") text = turnMarkdown(ids.map(entryById).filter((e): e is Entry => !!e));
  else {
    const shown = Array.from(log.querySelectorAll<HTMLElement>("article.entry.assistant"));
    text = plainText(ids.map((id) => shown.find((el) => el.dataset.id === id)).filter((el): el is HTMLElement => !!el));
  }
  vscode.postMessage({ type: "copy", text });
  button.innerHTML = icons.check;
  button.classList.add("copied");
  clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(
    setTimeout(() => {
      button.innerHTML = icons[button.dataset.icon as IconName];
      button.classList.remove("copied");
    }, 1500),
  );
}

/** The expanded rows showing this call, in the conversation and in merged side discussions. */
const openRows = (id: string) =>
  Array.from(log.querySelectorAll<HTMLDetailsElement>("details.tool-call[open]")).filter((d) => d.dataset.id === id);

log.addEventListener(
  "toggle",
  (e) => {
    const d = e.target as HTMLElement;
    if (!(d instanceof HTMLDetailsElement) || !d.classList.contains("tool-call")) return;
    const id = d.dataset.id ?? "";
    if (d.open) {
      openTools.add(id);
      fillToolCall(d);
    } else openTools.delete(id);
  },
  true,
);

function nearBottom(): boolean {
  return log.scrollHeight - log.scrollTop - log.clientHeight < 80;
}

function append(entry: Entry): void {
  const stick = nearBottom();
  const el = entryElement(entry);
  log.appendChild(el);
  placeThinking();
  linkFiles(el);
  void drawDiagrams(el);
  addCopyButtons(el);
  if (stick) log.scrollTop = log.scrollHeight;
}

/**
 * Shows an entry that came again with more text: a reply that grew a finished
 * paragraph. What already shows stays as it is, so the eye keeps its place and an
 * open hover card or selection survives; only the new paragraphs are added.
 */
function grow(before: Entry, entry: Entry): void {
  let el = Array.from(log.querySelectorAll<HTMLElement>("article.entry")).find((x) => x.dataset.id === entry.id);
  if (!el) return;
  const stick = nearBottom();
  if (entry.kind === "assistant" && entry.text.startsWith(before.text)) {
    const added = document.createElement("div");
    added.innerHTML = markup.render(entry.text.slice(before.text.length), snapshot);
    // Before the copy buttons and a side discussion's chip, if one is anchored to the paragraphs already shown.
    const chip = el.querySelector(":scope > .reply-copy, :scope > .side-chip, :scope > .side-merged");
    for (const node of Array.from(added.childNodes)) el.insertBefore(node, chip);
  } else {
    const fresh = entryElement(entry);
    el.replaceWith(fresh);
    el = fresh;
  }
  linkFiles(el);
  void drawDiagrams(el);
  addCopyButtons(el);
  if (stick) log.scrollTop = log.scrollHeight;
}

/** The row at the end of the conversation, where the reply will appear, while Claude thinks. */
const thinkingRow = document.createElement("div");
thinkingRow.className = "thinking";
thinkingRow.textContent = "Claude is thinking…";
thinkingRow.setAttribute("role", "status");

/** Keeps the thinking row last in the conversation, or takes it out. */
function placeThinking(): void {
  if (!thinking) thinkingRow.remove();
  else if (log.lastElementChild !== thinkingRow) log.append(thinkingRow);
}

function setActivity(list: Activity[]): void {
  const stick = nearBottom();
  activity = list;
  // A call that was still running when its row was expanded has finished: ask again for its output.
  for (const [id, d] of toolDetails) {
    if (!d?.running || list.some((a) => a.id === id)) continue;
    toolDetails.delete(id);
    for (const row of openRows(id)) fillToolCall(row);
  }
  thinking = list.some((a) => a.kind === "thinking");
  placeThinking();
  if (stick) log.scrollTop = log.scrollHeight;
  renderSpinner();
}

function renderAll(): void {
  const top = log.scrollTop;
  const stick = nearBottom();
  // Not .map(entryElement): its index would be taken for a side discussion's number.
  log.replaceChildren(...entries.map((e) => entryElement(e)));
  if (entries.length) placeOriginNote();
  linkFiles(log);
  void drawDiagrams(log);
  addCopyButtons(log);
  if (!entries.length) {
    log.innerHTML = isSide()
      ? `<p class="empty">Ask about the passage above. The main discussion does not see this one unless you bring it back.</p>`
      : thisSession()
        ? `<p class="empty">This session has no messages to show.</p>`
        : `<p class="empty">Ask Claude something. References like [[T1]] and [[D3]] in replies get hover cards. Select text in a reply to discuss it on the side.</p>`;
  }
  placeThinking();
  log.scrollTop = stick ? log.scrollHeight : top;
}

let diagramCount = 0;
async function drawDiagrams(root: HTMLElement): Promise<void> {
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(".mermaid:not([data-done])"))) {
    el.dataset.done = "1";
    const src = el.dataset.src ?? "";
    try {
      const { svg } = await mermaid.render(`diagram-${++diagramCount}`, el.dataset.draw ?? src);
      el.innerHTML = svg;
      bindDiagramRefs(el);
      // Measured at full size; drawn fitted until clicked.
      el.classList.add("full");
      const wide = el.scrollWidth > el.clientWidth + 4;
      el.classList.remove("full");
      if (wide) {
        el.classList.add("wide");
        const hint = document.createElement("div");
        hint.className = "diagram-hint";
        hint.textContent = "Shrunk to fit the panel: click the diagram for full size.";
        el.after(hint);
      }
    } catch (err) {
      el.classList.add("broken");
      el.innerHTML = `<div class="diagram-error">Diagram failed: ${escapeHtml(String((err as Error).message ?? err))}</div><pre><code>${escapeHtml(src)}</code></pre>`;
    }
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Turns the marked labels of a drawn diagram into references (src/core/diagram.ts):
 * a <span> in an HTML label, a <tspan> in SVG text. A box whose whole label is one
 * reference is bound to it, so the whole box shows its card (see refOf).
 */
function bindDiagramRefs(el: HTMLElement): void {
  if (!el.dataset.refs) return;
  const refs = JSON.parse(el.dataset.refs) as Array<Record<string, string>>;
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text);
  splitMarked(nodes.map((n) => n.data)).forEach((pieces, i) => {
    const node = nodes[i];
    if (pieces.every((p) => p.ref === undefined) && pieces.map((p) => p.text).join("") === node.data) return;
    const parent = node.parentElement;
    // Text that is not drawn, such as a <title>, only loses its marks.
    if (!parent || parent.closest("style, title, desc")) {
      node.data = pieces.map((p) => p.text).join("");
      return;
    }
    const svg = parent instanceof SVGElement;
    const out = document.createDocumentFragment();
    for (const piece of pieces) {
      const attrs = piece.ref === undefined ? undefined : refs[piece.ref];
      if (!attrs) {
        out.append(piece.text);
        continue;
      }
      const ref = svg ? document.createElementNS(SVG_NS, "tspan") : document.createElement("span");
      for (const [name, value] of Object.entries(attrs)) ref.setAttribute(name, value);
      ref.textContent = piece.text;
      out.append(ref);
    }
    node.replaceWith(out);
  });
  const bare = (text: string | null) => (text ?? "").replace(/\s+/g, "");
  for (const box of Array.from(el.querySelectorAll<SVGGElement>("g.node"))) {
    const inside = Array.from(box.querySelectorAll<Element>(".ref"));
    const keys = new Set(inside.map((r) => r.getAttribute("data-key")));
    if (keys.size === 1 && bare(box.textContent) === bare(inside.map((r) => r.textContent).join(""))) box.dataset.bound = "";
  }
}

// The top bar: what renderBar writes, then the activity spinner, which stays put
// so its animation and hover card survive the bar being redrawn.
const barInfo = document.createElement("span");
barInfo.className = "bar-info";
const spinner = document.createElement("span");
spinner.className = "activity ref";
spinner.dataset.kind = "activity";
spinner.tabIndex = 0;
spinner.hidden = true;
const spinnerCount = document.createElement("span");
spinnerCount.className = "n";
spinner.append(Object.assign(document.createElement("span"), { className: "ring" }), spinnerCount);
// The model comes last, so the spinner, there only while something runs, does not move it.
const modelButton = Object.assign(document.createElement("button"), { type: "button", id: "model", className: "model", hidden: true });
bar.append(barInfo, spinner, modelButton);

function renderSpinner(): void {
  spinner.hidden = !activity.length;
  spinnerCount.textContent = String(activity.length);
  spinner.setAttribute("aria-label", `${activity.length} running`);
  if (hover.shown !== spinner || card.hidden) return;
  if (activity.length) {
    card.innerHTML = cardHtml(spinner);
    hover.place(spinner);
  } else hover.close();
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function activityCard(): string {
  if (!activity.length) return "";
  const rows = activity.map(
    (a) =>
      `<li><div class="activity-head"><span class="badge">${escapeHtml(a.kind)}</span><span class="muted">since ${clock(a.since)}</span>` +
      (a.background ? `<button type="button" class="secondary" data-action="stop-task" data-id="${escapeHtml(a.id)}">Stop</button>` : "") +
      `</div>` +
      (a.text ? `<code>${escapeHtml(a.text)}</code>` : "") +
      `</li>`,
  );
  return `<div class="card-head"><span class="card-key">${activity.length} running</span></div><ul class="activity-list">${rows.join("")}</ul>`;
}

function renderBar(): void {
  const openDecisions = snapshot.decisions.filter((d) => d.status === "open").length;
  const decided = snapshot.decisions.filter((d) => d.status === "decided").length;
  const promoted = snapshot.decisions.filter((d) => d.status === "promoted").length;
  const openTerms = snapshot.terms.filter((t) => t.status === "open").length;
  const settled = snapshot.terms.filter((t) => t.status === "settled").length;
  const session = snapshot.sessionId ? snapshot.sessionId.slice(0, 8) : "new";
  const folder = (snapshot.project ?? "").split("/").filter(Boolean).pop() ?? "";
  const side = thisSide();
  const opened = thisSession();
  const where = side
    ? `<span class="project">S${side.id} · side discussion${view.kind === "side" && view.of ? ` of session ${escapeHtml(view.of.slice(0, 8))}` : ""} · read-only · ${side.mode}</span>`
    : opened
      ? `<span class="project" title="Session ${escapeHtml(opened.id)}">session ${escapeHtml(opened.id.slice(0, 8))} · read-only · ${opened.source === "panel" ? "kept by the panel" : opened.source === "archive" ? "from its archived transcript" : "from its transcript"}</span>`
      : snapshot.noFolder
        ? `<span class="project warn" title="${escapeHtml(snapshot.project)}">no folder open: using ~</span>`
        : `<span class="project" title="${escapeHtml(snapshot.project)}">${escapeHtml(folder)}</span>` +
          `<span class="session" title="Session ${escapeHtml(snapshot.sessionId)}">session ${escapeHtml(session)}</span>`;
  // A conversation that takes no messages here, read-only or merged, has no model to switch.
  const live = !opened && side?.status !== "merged";
  barInfo.innerHTML =
    where +
    `<span class="count${openDecisions ? " open" : ""}">dec: ${openDecisions} open · ${decided} decided${promoted ? ` · ${promoted} promoted` : ""}</span>` +
    `<span class="count${openTerms ? " open" : ""}">terms: ${openTerms} open · ${settled} settled</span>` +
    `<span class="spacer"></span>` +
    `<span class="busy"${working ? "" : " hidden"}>${escapeHtml(working ?? "")}</span>`;
  modelButton.hidden = !(model && live);
  modelButton.textContent = model?.name ?? "";
  modelButton.title = model ? `${model.id}: click to switch the model for this conversation` : "";
}

/** The side panel's strip: the passage, and Bring back and Merge with their costs. */
function renderSidebar(): void {
  const opened = thisSession();
  if (opened) {
    sidebar.hidden = false;
    sidebar.innerHTML =
      `<p class="session-title">${escapeHtml(opened.title)}</p>` +
      `<div class="side-actions"><button type="button" id="continue" title="Make this session the main conversation. The current main conversation stays in Open session.">Continue this session</button></div>`;
    composer.hidden = true;
    return;
  }
  const side = thisSide();
  sidebar.hidden = !side;
  if (!side) return;
  const merged = side.status === "merged";
  const has = entries.some((e) => e.kind === "assistant");
  // ADR 20261216-144053 (amended): a session open read-only takes no messages, so nothing is brought back to it until it is continued.
  const of = view.kind === "side" ? view.of : undefined;
  sidebar.innerHTML =
    `<blockquote class="side-quote">${escapeHtml(side.quote)}</blockquote>` +
    (of
      ? `<p class="muted">Forked from session ${escapeHtml(of.slice(0, 8))}, open read-only. To bring this side discussion back, Continue that session.</p>`
      : merged
      ? `<p class="muted">Merged into the main discussion. This side discussion is closed.</p>`
      : `<div class="side-actions">` +
        `<button type="button" id="bring-back" ${has && !working ? "" : "disabled"} title="Claude writes a short summary, which you can edit before it goes out with your next main message. One extra request.">Bring back${costs.bringBack ? ` · ${escapeHtml(costs.bringBack)}` : ""}</button>` +
        `<button type="button" id="merge" class="secondary" ${has && !working ? "" : "disabled"} title="The whole side discussion goes out with your next main message, stays in the main context, and this side discussion closes.">Merge${costs.merge ? ` · ${escapeHtml(costs.merge)}` : ""}</button>` +
        `</div>`);
  composer.hidden = merged;
}

function renderAttachments(): void {
  attachmentsEl.hidden = view.kind !== "main" || !attachments.length;
  attachmentsEl.replaceChildren();
  for (const a of attachments) {
    const box = document.createElement("div");
    box.className = "attachment";
    const head = document.createElement("div");
    head.className = "attachment-head";
    head.innerHTML =
      a.kind === "summary"
        ? `Goes with your next message: ${sideRef({ id: a.sideId } as SideInfo)} summary <span class="muted">(edit below)</span>`
        : `Goes with your next message: ${sideRef({ id: a.sideId } as SideInfo)} merged in full <span class="muted">(~${Math.ceil(a.text.length / 4 / 100) / 10}k tokens)</span>`;
    box.append(head);
    if (a.kind === "summary") {
      const drop = document.createElement("button");
      drop.type = "button";
      drop.className = "link";
      drop.textContent = "Remove";
      drop.addEventListener("click", () => vscode.postMessage({ type: "dropAttachment", sideId: a.sideId }));
      head.append(drop);
      const text = document.createElement("textarea");
      text.rows = Math.min(6, a.text.split("\n").length + 1);
      text.value = a.text;
      text.addEventListener("input", () => {
        a.text = text.value;
        vscode.postMessage({ type: "editAttachment", sideId: a.sideId, text: text.value });
      });
      box.append(text);
    }
    attachmentsEl.append(box);
  }
}

function setBusy(value: boolean): void {
  busy = value;
  // A new turn makes the last guess stale.
  if (busy && suggestion) setSuggestion("");
  stop.hidden = !busy;
  renderBar();
}

// --- hover cards ---------------------------------------------------------------

function term(key: string): TermEntry | undefined {
  const id = Number(key.slice(1));
  return snapshot.terms.find((t) => t.id === id);
}

/** The items the project's Markdown files define, looked up by key; rebuilt when they change. */
let docIndex = new DocumentIndex();
const documentItem = (key: string) => docIndex.get(key);

function cardHtml(el: HTMLElement): string {
  const { kind = "", key = "", line, url } = el.dataset;
  if (kind === "activity") return activityCard();
  if (kind === "term") {
    const t = term(key);
    return t ? termCard(t, hover.codeNames.get(t.id)) : `<p>${escapeHtml(key)} is not in the term list.</p>`;
  }
  if (kind === "retired") {
    const t = term(key);
    return t ? retiredCard(t, el.textContent ?? "", hover.codeNames.get(t.id)) : "";
  }
  if (kind === "hint") {
    const t = term(key);
    const near = el.dataset.near === "typo" ? "typo" : "inflection";
    return t ? hintCard({ entry: t, matched: el.textContent ?? "", word: el.dataset.word ?? "", kind: near }) : "";
  }
  if (kind === "decision") {
    const d = snapshot.decisions.find((x) => `D${x.id}` === key);
    return d ? decisionCard(d, documentItem) : `<p>${escapeHtml(key)} is not in this session's ledger.</p>`;
  }
  if (kind === "document") {
    const item = documentItem(key);
    return item ? documentCard(item, documentItem) : missingDocumentCard(key, docIndex.lookedIn(key));
  }
  if (kind === "message") {
    const at = parseMessageKey(key);
    const gist = messages().get(key);
    if (!at || !gist) {
      const where = at?.side
        ? at.side === thisSide()?.id ? "this side discussion" : sides.some((x) => x.id === at.side) ? `side discussion S${at.side}` : "a side discussion of this session"
        : isSide() ? "the main discussion" : thisSession() ? "this session" : "the panel's history";
      return `<p>${escapeHtml(key)} is not in ${where}.</p>`;
    }
    const click = isOwn(key) ? "Click to scroll to it." : at.side ? `Click to open S${at.side} at it.` : "Click to show it in the main discussion.";
    return (
      `<div class="card-head"><span class="card-key">${escapeHtml(key)}</span><span class="badge">your message</span></div>` +
      `<p>${escapeHtml(excerpt(gist.text, 200))}</p>` +
      (gist.answer ? `<p><span class="muted">Answer:</span> ${escapeHtml(excerpt(gist.answer, 200))}</p>` : "") +
      `<p class="muted">${click}</p>`
    );
  }
  if (kind === "side") {
    const s = sides.find((x) => `S${x.id}` === key) ?? (thisSide() && `S${thisSide()!.id}` === key ? thisSide() : undefined);
    if (!s) return `<p>${escapeHtml(key)} is not a side discussion in this session.</p>`;
    return sideCard(s, { onPassage: el.matches("mark.side-anchor"), click: "Click to open it." });
  }
  if (kind === "ticket") {
    const t = tickets.get(key);
    return ticketCardHtml(key, t, {
      fetchCost,
      url: url ?? t?.url,
      fetchLabel: "Fetch",
      graph: "show",
      linked: neighbours(tickets as Map<string, GraphTicket>, key).length > 0,
      nav: true,
    });
  }
  if (kind === "path") {
    // The extension gives a folder a trailing slash.
    const folder = key.endsWith("/");
    return (
      `<div class="card-head"><span class="badge">${folder ? "folder" : "file"}</span></div>` +
      `<p><code>${escapeHtml(key)}${line ? `:${line}` : ""}</code></p>` +
      `<p class="muted">${folder ? "Click to show it in the Explorer." : "Click to open it in the editor."}</p>`
    );
  }
  return `<p>No term or decision named <strong>${escapeHtml(key)}</strong>.</p>`;
}

/** The reference at a target: one in the text, or the one a diagram's box is bound to. */
const refOf = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return el?.closest?.<HTMLElement>(".ref") ?? el?.closest?.("g.node[data-bound]")?.querySelector<HTMLElement>(".ref") ?? undefined;
};
/** What shows a card under the pointer: a reference, or else a side discussion's passage. */
const hoverOf = (target: EventTarget | null) =>
  refOf(target) ?? (target as HTMLElement | null)?.closest?.<HTMLElement>("mark.side-anchor") ?? undefined;

const hover = new Hover({
  card,
  target: hoverOf,
  content: cardHtml,
  decision: (id) => snapshot.decisions.find((d) => d.id === id),
  post: (m) => vscode.postMessage(m),
  action(action, button) {
    if (action !== "stop-task") return;
    button.setAttribute("disabled", "");
    button.textContent = "Stopping…";
    vscode.postMessage({ type: "stopTask", id: button.dataset.id ?? "" });
  },
});
// The pointer rests on a reference a moment before its card shows (HOVER_DELAY).
hover.watch(log, { focus: true, delay: HOVER_DELAY });
hover.watch(bar, { focus: true, delay: HOVER_DELAY });
hover.watch(attachmentsEl, { delay: HOVER_DELAY });

function activate(ref: HTMLElement): void {
  const { kind, key = "", line, url } = ref.dataset;
  if (kind === "path") vscode.postMessage({ type: "openFile", path: key, line: line ? Number(line) : undefined });
  else if (kind === "document" && documentItem(key)) {
    hover.close();
    vscode.postMessage({ type: "openFile", path: documentItem(key)!.path, line: documentItem(key)!.line });
  }
  else if (kind === "message") {
    // ADR 20261218-170606: another panel's message opens that panel at it.
    if (isOwn(key)) scrollToMessage(parseMessageKey(key)!.n);
    else {
      hover.close();
      vscode.postMessage({ type: "openMessage", key });
    }
  }
  else if (kind === "side") {
    hover.close();
    vscode.postMessage({ type: "openSide", id: Number(key.slice(1)) });
  } else if (kind === "ticket" && (url ?? tickets.get(key)?.url)) vscode.postMessage({ type: "openUrl", url: url ?? tickets.get(key)!.url! });
  // Terms and decisions: pin the card so it can be read and copied.
  else hover.togglePin(ref);
}

function scrollToMessage(n: number): void {
  const target = document.getElementById(`m${n}`);
  if (target) flashEntry(target);
}

/** Scrolls an entry into view, or a place in it such as a passage, and flashes the entry. */
function flashEntry(target: HTMLElement, at: HTMLElement = target): void {
  hover.close();
  at.scrollIntoView({ block: "center", behavior: "smooth" });
  target.classList.remove("flash");
  void target.offsetWidth; // restart the animation when the same message is cited twice
  target.classList.add("flash");
}

/**
 * P41: the band Go to origin puts above the message it lands on, or at the start
 * when only the session is known, naming what it is the origin of. One at a time,
 * closed with its ×; kept when the log is drawn again, as when the ledger comes.
 */
function placeOriginNote(): HTMLElement | undefined {
  log.querySelector(".origin-note")?.remove();
  if (!shownNote) return undefined;
  const { entryId } = shownNote;
  const before = entryId ? Array.from(log.querySelectorAll<HTMLElement>("article.entry")).find((el) => el.dataset.id === entryId) : undefined;
  const note = document.createElement("div");
  note.className = "origin-note";
  note.setAttribute("role", "note");
  const said = document.createElement("span");
  said.textContent = shownNote.text;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "origin-note-close";
  close.title = "Close";
  close.setAttribute("aria-label", "Close");
  close.textContent = "×";
  close.addEventListener("click", () => {
    shownNote = undefined;
    note.remove();
  });
  note.append(said, close);
  log.insertBefore(note, before ?? log.firstChild);
  return note;
}

/** Inserts [[KEY]] at the cursor in the composer: [[M7]], or [[S1.M3]] in a side discussion. */
function cite(key: string): void {
  const ref = `[[${key}]] `;
  const at = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, at);
  const pad = before && !/\s$/.test(before) ? " " : "";
  input.value = before + pad + ref + input.value.slice(input.selectionEnd ?? at);
  const caret = at + pad.length + ref.length;
  input.focus();
  input.setSelectionRange(caret, caret);
  drawMarks();
  saveState();
}

document.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const ref = refOf(target);
  if (ref) return activate(ref);
  const badge = target.closest?.(".msg-n") as HTMLElement | null;
  if (badge) return cite(badge.dataset.key ?? "");
  const copyTarget = target.closest?.("button.copy") as HTMLElement | null;
  if (copyTarget) return copy(copyTarget);
  const anchor = target.closest?.("mark.side-anchor") as HTMLElement | null;
  if (anchor && window.getSelection()?.isCollapsed) return vscode.postMessage({ type: "openSide", id: Number(anchor.dataset.side) });
  if (target.id === "bring-back") return vscode.postMessage({ type: "bringBack" });
  if (target.id === "merge") return vscode.postMessage({ type: "merge" });
  if (target.id === "continue") return vscode.postMessage({ type: "continue" });
  if (target.id === "model") return vscode.postMessage({ type: "pickModel" });
  const diagram = target.closest?.(".mermaid.wide") as HTMLElement | null;
  if (diagram) {
    diagram.classList.toggle("full");
    return;
  }
  const link = target.closest?.("a[href]") as HTMLAnchorElement | null;
  if (link) {
    e.preventDefault();
    vscode.postMessage({ type: "openUrl", url: link.href });
    return;
  }
});
log.addEventListener("keydown", (e) => {
  const ref = refOf(e.target);
  const go = termKey(e, ref);
  if (go) return vscode.postMessage(go);
  if (ref && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    activate(ref);
  }
  if (e.key === "Escape") hover.close();
});
log.addEventListener("scroll", () => {
  // A reply arriving scrolls the log; an answer being typed in the card stays, and
  // so does the spinner's card, which is not in the log.
  if (hover.shown !== spinner && !card.contains(document.activeElement)) {
    hover.pinned = undefined;
    card.hidden = true;
  }
  hideSelectionActions();
});

// --- side discussions and terms from a selection -----------------------------------

const selectionActions = $<HTMLDivElement>("selection-actions");
const proposeButton = $<HTMLButtonElement>("propose");
let selected: { entryId: string; quote: string } | undefined;

function hideSelectionActions(): void {
  selectionActions.hidden = true;
  discussButton.hidden = true;
  proposeButton.hidden = true;
}

function onSelection(): void {
  hideSelectionActions();
  selected = undefined;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const entry = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(".entry.assistant, .entry.user");
  const quote = sel.toString().trim();
  if (!entry?.dataset.id || quote.length < 2 || !log.contains(entry)) return;
  selected = { entryId: entry.dataset.id, quote };
  // Side discussions start from the main conversation, or fork a session open read-only (P42).
  if (view.kind !== "side") {
    discussButton.textContent = `Discuss${costs.discuss ? ` · ${costs.discuss}` : ""}`;
    discussButton.title =
      view.kind === "session"
        ? "Open a read-only side discussion about the selected text, forked from this session where its turn ends."
        : "Open a read-only side discussion about the selected text. The main discussion stays where it is.";
    discussButton.hidden = false;
  }
  // ADR 20261222-125326: a word or short phrase no entry has yet can be proposed as a term, in any panel.
  proposeButton.hidden = !proposable(quote, snapshot.terms);
  if (discussButton.hidden && proposeButton.hidden) return;
  const r = range.getBoundingClientRect();
  selectionActions.hidden = false;
  const width = selectionActions.offsetWidth;
  selectionActions.style.left = `${Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))}px`;
  selectionActions.style.top = `${Math.min(r.bottom + 6, window.innerHeight - 40)}px`;
}

log.addEventListener("mouseup", () => setTimeout(onSelection, 0));
log.addEventListener("keyup", (e) => {
  if (e.shiftKey) onSelection();
});
document.addEventListener("selectionchange", () => {
  if (window.getSelection()?.isCollapsed) hideSelectionActions();
});
// Keep the selection when a button is pressed.
selectionActions.addEventListener("mousedown", (e) => e.preventDefault());
discussButton.addEventListener("click", () => {
  if (!selected) return;
  vscode.postMessage({ type: "discuss", ...selected });
  window.getSelection()?.removeAllRanges();
  hideSelectionActions();
  selected = undefined;
});
proposeButton.addEventListener("click", () => {
  if (!selected) return;
  vscode.postMessage({ type: "proposeTerm", quote: selected.quote });
  window.getSelection()?.removeAllRanges();
  hideSelectionActions();
  selected = undefined;
});

// --- composer ------------------------------------------------------------------

/** Claude Code's guess at the next message: grey in the empty composer, Tab takes it. */
let suggestion = "";

function setSuggestion(text: string): void {
  suggestion = text;
  const hint = isSide()
    ? "Ask about the passage. Enter sends, Shift+Enter adds a line."
    : "Message Claude. Enter sends, Shift+Enter adds a line.";
  input.placeholder = suggestion ? `${suggestion}  (Tab to use)` : hint;
}

/** Where Up and Down have got to in what the user sent. Typing makes the text a new draft. */
let recall: Recall = { at: null, draft: "" };

/** Up only from the first line and Down only from the last, so the keys still move within a long message. */
function recallKey(e: KeyboardEvent): "up" | "down" | undefined {
  if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return undefined;
  if (input.selectionStart !== input.selectionEnd) return undefined;
  const at = input.selectionStart ?? 0;
  if (e.key === "ArrowUp" && !input.value.slice(0, at).includes("\n")) return "up";
  if (e.key === "ArrowDown" && !input.value.slice(at).includes("\n")) return "down";
  return undefined;
}

// `@` completes files, folders and references; `/` at the start, skills and commands.
const completeEl = $<HTMLElement>("complete");
/** The skills and commands `/` offers, from the extension. */
let commands: CommandInfo[] = [];
/** What the popup shows, for which `@…` or `/…`, and the row picked; undefined while it is closed. */
let completing: { trigger: Trigger; items: Completion[]; at: number } | undefined;
/** The extension's answer to the latest `@…`: files and folders. Kept until the next answer, so the list does not flicker. */
let fileItems: Completion[] = [];
let fileRequest = 0;
/** Where Esc closed the popup: it stays closed until a new `@` or `/` is typed. */
let dismissed: number | undefined;

const KIND_LABEL: Record<Completion["kind"], string> = {
  file: "file", folder: "folder", command: "command", decision: "decision",
  term: "term", ticket: "ticket", message: "message", side: "side", document: "document",
};

function refSource() {
  return {
    decisions: snapshot.decisions,
    terms: snapshot.terms,
    messages: [...messages()].map(([key, g]) => ({ key, text: g.text })),
    sides,
    tickets: Array.from(tickets.values()).filter((t) => !t.missing).map((t) => ({ key: t.key, label: t.label, title: t.title?.value })),
    documents: snapshot.documents,
  };
}

/**
 * Opens, refreshes or closes the popup for what the caret is in now. With ask, the
 * extension is asked for the files and commands to match; without, the popup is
 * drawn from what has come so far.
 */
function updateCompletion(ask = true): void {
  const caret = input.selectionStart ?? 0;
  const trigger = input.selectionStart === input.selectionEnd ? triggerAt(input.value, caret) : undefined;
  if (!trigger || trigger.start === dismissed) return closeCompletion(trigger ? undefined : "forget");
  dismissed = undefined;
  const fresh = !completing || completing.trigger.char !== trigger.char || completing.trigger.start !== trigger.start;
  if (trigger.char === "/") {
    // New skills show without reopening the panel.
    if (fresh && ask) vscode.postMessage({ type: "listCommands" });
    return showCompletions(trigger, commandCompletions(commands, trigger.query), fresh);
  }
  if (fresh && ask) fileItems = [];
  if (ask) vscode.postMessage({ type: "completeFiles", id: ++fileRequest, query: trigger.query });
  showCompletions(trigger, mergeCompletions(refCompletions(refSource(), trigger.query), fileItems), fresh);
}

function showCompletions(trigger: Trigger, items: Completion[], fresh: boolean): void {
  if (!items.length) return closeCompletion();
  const at = fresh || !completing ? 0 : Math.min(completing.at, items.length - 1);
  completing = { trigger, items, at };
  completeEl.replaceChildren(
    ...items.map((c, i) => {
      const row = document.createElement("div");
      row.className = "complete-row";
      row.id = `complete-${i}`;
      row.setAttribute("role", "option");
      row.dataset.i = String(i);
      row.innerHTML =
        `<span class="badge">${escapeHtml(c.badge ?? KIND_LABEL[c.kind])}</span><span class="label">${escapeHtml(c.label)}</span>` +
        (c.detail ? `<span class="detail">${escapeHtml(c.detail)}</span>` : "");
      row.title = c.detail ? `${c.label}  ${c.detail}` : c.label;
      return row;
    }),
  );
  completeEl.hidden = false;
  selectCompletion(at);
}

function selectCompletion(at: number): void {
  if (!completing) return;
  completing.at = at;
  for (const row of Array.from(completeEl.children)) row.setAttribute("aria-selected", String(row.id === `complete-${at}`));
  input.setAttribute("aria-activedescendant", `complete-${at}`);
  completeEl.children[at]?.scrollIntoView({ block: "nearest" });
}

function closeCompletion(forget?: "forget"): void {
  if (forget) dismissed = undefined;
  completing = undefined;
  completeEl.hidden = true;
  completeEl.replaceChildren();
  input.removeAttribute("aria-activedescendant");
}

function acceptCompletion(at: number): void {
  if (!completing) return;
  const chosen = completing.items[at];
  const next = applyCompletion(input.value, input.selectionStart ?? 0, completing.trigger, chosen.insert);
  input.value = next.text;
  input.focus();
  input.setSelectionRange(next.caret, next.caret);
  drawMarks();
  recall = { at: null, draft: "" };
  saveState();
  closeCompletion();
  // A folder goes on to what is in it.
  updateCompletion();
}

/** The popup's keys: Up and Down (or Ctrl+N and Ctrl+P) pick, Enter and Tab take, Esc closes. True when the key was the popup's. */
function completionKey(e: KeyboardEvent): boolean {
  if (!completing || e.isComposing) return false;
  const n = completing.items.length;
  const dir = listStep(e);
  if (dir) {
    selectCompletion((completing.at + dir + n) % n);
  } else if (e.altKey || e.ctrlKey || e.metaKey) {
    return false;
  } else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
    acceptCompletion(completing.at);
  } else if (e.key === "Escape") {
    dismissed = completing.trigger.start;
    closeCompletion();
    // Not also a Stop.
    e.stopPropagation();
  } else return false;
  e.preventDefault();
  return true;
}

// Keep the caret in the composer while a row is clicked.
completeEl.addEventListener("mousedown", (e) => e.preventDefault());
completeEl.addEventListener("click", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>(".complete-row");
  if (row) acceptCompletion(Number(row.dataset.i));
});
input.addEventListener("blur", () => closeCompletion());
input.addEventListener("click", () => updateCompletion());
input.addEventListener("keyup", (e) => {
  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) updateCompletion();
});

/** Draws the references in the composer's text again, behind it. */
function drawMarks(): void {
  // A last empty line takes no height in the layer unless something is on it.
  inputMarks.innerHTML = markup.marks(input.value, snapshot) + (input.value.endsWith("\n") ? " " : "");
  linkFiles(inputMarks);
  fitMarks();
}

/** Sizes the layer to the text box's inside, which a scrollbar narrows, and scrolls it with the text. */
function fitMarks(): void {
  inputMarks.style.width = `${input.clientWidth + input.clientLeft * 2}px`;
  inputMarks.style.height = `${input.clientHeight + input.clientTop * 2}px`;
  inputMarks.scrollTop = input.scrollTop;
}

input.addEventListener("scroll", () => (inputMarks.scrollTop = input.scrollTop));
new ResizeObserver(fitMarks).observe(input);

input.value = vscode.getState()?.draft ?? "";
drawMarks();
input.addEventListener("input", () => {
  drawMarks();
  recall = { at: null, draft: "" };
  if (suggestion) setSuggestion("");
  saveState();
  updateCompletion();
});
input.addEventListener("keydown", (e) => {
  if (completionKey(e)) return;
  // isComposing: Enter that confirms an IME word must not send.
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    composer.requestSubmit();
    return;
  }
  if (e.key === "Tab" && suggestion && !input.value && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    input.value = suggestion;
    input.setSelectionRange(input.value.length, input.value.length);
    drawMarks();
    setSuggestion("");
    saveState();
    return;
  }
  const dir = recallKey(e);
  if (!dir) return;
  const next = step(sentTexts(entries), recall, dir, input.value);
  if (!next) return;
  e.preventDefault();
  recall = next.recall;
  input.value = next.text;
  // Up leaves the caret at the start and Down at the end, so holding the key keeps stepping.
  const caret = dir === "up" ? 0 : input.value.length;
  input.setSelectionRange(caret, caret);
  drawMarks();
  saveState();
});
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  if (!text.trim()) return;
  vscode.postMessage({ type: "send", text });
  input.value = "";
  drawMarks();
  closeCompletion("forget");
  recall = { at: null, draft: "" };
  setSuggestion("");
  saveState();
  log.scrollTop = log.scrollHeight;
});
stop.addEventListener("click", () => vscode.postMessage({ type: "interrupt" }));

/** Text selected where the key was pressed: in a text box its own selection, else the page's. */
function hasSelection(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    return target.selectionStart !== target.selectionEnd;
  }
  return !(window.getSelection()?.isCollapsed ?? true);
}

// Ctrl+C anywhere and Esc in the composer stop the turn, as the Stop button does.
document.addEventListener("keydown", (e) => {
  if (!stopsTurn(e, e.target === input ? "composer" : "page", busy, hasSelection(e.target))) return;
  e.preventDefault();
  vscode.postMessage({ type: "interrupt" });
});

// --- messages from the extension ------------------------------------------------

function setView(next: View): void {
  view = next;
  saveState();
  setSuggestion(suggestion);
}

/**
 * When the pointer last went down in the page. A click into the panel makes it
 * active too, and that click (selecting a reply's text, opening a card) is the
 * user's: the composer does not take the focus from it.
 */
let lastPointerDown = 0;
document.addEventListener("pointerdown", () => (lastPointerDown = Date.now()), true);
const CLICK_ACTIVATES_MS = 500;

/**
 * How long a request for the focus keeps trying. A panel just created gets the
 * focus from VS Code a moment after it asks.
 */
const FOCUS_WAIT_MS = 2000;
let focusWanted = 0;
window.addEventListener("focus", () => {
  if (Date.now() > focusWanted) return;
  focusWanted = 0;
  focusComposer();
});

/**
 * The extension asks for the focus: the panel came to the front, or a conversation
 * started in it. The page takes it at once, since VS Code may not pass it on: its
 * webview host skips that when it still holds the page as its last focus, as after
 * the user went to another file or the Output panel and came back. If the page has
 * no focus to take yet, as when just created, it takes it when it arrives.
 */
function takeFocus(): void {
  focusComposer();
  if (!document.hasFocus()) focusWanted = Date.now() + FOCUS_WAIT_MS;
}

/** Puts the cursor in the composer, at the end of what is there, when it is shown and nothing else asked for the focus. */
function focusComposer(): void {
  if (composer.hidden || Date.now() - lastPointerDown < CLICK_ACTIVATES_MS) return;
  // The page's last focus is not focus: when the page has none, the composer may still be its active element.
  if (document.hasFocus() && document.activeElement === input) return;
  window.focus();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

window.addEventListener("message", (event: MessageEvent<ToWebview>) => {
  const m = event.data;
  switch (m.type) {
    case "focusComposer":
      takeFocus();
      break;
    case "init":
      setView(m.view);
      entries = m.entries;
      snapshot = { ...m.snapshot, documents: m.documents };
      docIndex = new DocumentIndex(m.documents);
      settings = m.settings;
      sides = m.sides;
      attachments = m.attachments;
      costs = m.costs;
      remakeMarkup();
      drawMarks();
      setBusy(m.busy);
      renderSidebar();
      renderAttachments();
      renderAll();
      markMissing();
      setActivity(m.activity);
      log.scrollTop = log.scrollHeight;
      // A panel just opened: ready to type. Init comes again when settings change,
      // so only while the page has the focus, never taking it from the editor.
      if (document.hasFocus()) focusComposer();
      break;
    case "entry": {
      const at = entries.findIndex((e) => e.id === m.entry.id);
      if (at >= 0) {
        const before = entries[at];
        entries[at] = m.entry;
        grow(before, m.entry);
        break;
      }
      if (!entries.length) log.replaceChildren();
      entries.push(m.entry);
      append(m.entry);
      if (m.entry.n !== undefined) markMissing();
      if (isSide()) renderSidebar();
      break;
    }
    case "snapshot":
      // The page keeps the document items with the snapshot, so markup reads both.
      snapshot = { ...m.snapshot, documents: snapshot.documents };
      renderBar();
      renderAll();
      drawMarks();
      markMissing();
      break;
    case "documents":
      snapshot = { ...snapshot, documents: m.items };
      docIndex = new DocumentIndex(m.items);
      renderAll();
      drawMarks();
      hover.refresh();
      break;
    case "busy":
      setBusy(m.busy);
      break;
    case "activity":
      setActivity(m.activity);
      break;
    case "suggestion":
      // Typed before it came: the user has their own next message.
      if (!input.value) setSuggestion(m.text);
      break;
    case "files":
      for (const [name, path] of Object.entries(m.found)) files.set(name, path);
      linkFiles(log);
      linkFiles(attachmentsEl);
      linkFiles(inputMarks);
      break;
    case "sides":
      sides = m.sides;
      setView(m.view);
      renderBar();
      renderSidebar();
      // A side panel shows no side chips, so only its red marks change: no redraw
      // each time a side discussion gets a message.
      if (!isSide()) renderAll();
      markMissing();
      break;
    case "mainMessages":
      mainMessages = m.messages;
      markMissing();
      if (hover.shown?.dataset.kind === "message") hover.refresh();
      break;
    case "attachments":
      attachments = m.attachments;
      renderAttachments();
      break;
    case "costs":
      costs = m.costs;
      renderSidebar();
      break;
    case "tickets":
      tickets = new Map(m.tickets.map((t) => [t.key, t]));
      fetchCost = m.fetchCost;
      // ADR 20261218-134952: a record for a key whose prefix is not listed makes it a
      // ticket, so the conversation is drawn again, only then.
      if (recordOnlyKeys(tickets.keys(), settings).join(" ") !== byRecord) {
        remakeMarkup();
        renderAll();
      }
      markMissing();
      // A ticket's card that is showing picks up the news, such as a finished fetch.
      if (hover.shown?.dataset.kind === "ticket") hover.refresh();
      break;
    case "reveal": {
      const target = m.entryId ? Array.from(log.querySelectorAll<HTMLElement>("article.entry")).find((el) => el.dataset.id === m.entryId) : undefined;
      if (m.note) shownNote = { text: m.note, entryId: target ? m.entryId : "" };
      const note = m.note ? placeOriginNote() : undefined;
      if (target) flashEntry(target, m.side ? target.querySelector<HTMLElement>(`mark.side-anchor[data-side="${m.side}"]`) ?? undefined : undefined);
      else note?.scrollIntoView({ block: "start", behavior: "smooth" });
      break;
    }
    case "commands":
      commands = m.commands;
      if (completing?.trigger.char === "/") updateCompletion(false);
      break;
    case "fileCompletions":
      // An answer to an older `@…` is dropped: the latest one is on its way.
      if (m.id !== fileRequest) break;
      fileItems = m.items;
      if (document.activeElement === input) updateCompletion(false);
      break;
    case "theme":
      reportLook();
      editorTheme = m.theme;
      if (highlighter) recolour(highlighter);
      applyTermColours(m.terms);
      break;
    case "working":
      working = m.label;
      renderBar();
      renderSidebar();
      break;
    case "model":
      model = m.model;
      renderBar();
      break;
    case "codeNames":
      hover.codeNamesCame(m.id, m.names);
      break;
    case "toolCall": {
      toolDetails.set(m.id, m.detail);
      for (const row of openRows(m.id)) fillToolCall(row);
      break;
    }
    case "clear":
      setSuggestion("");
      entries = [];
      setActivity([]);
      sides = [];
      attachments = [];
      renderAttachments();
      renderAll();
      markMissing();
      break;
  }
});

let redrawQueued = false;
/**
 * Draws the conversation again if it has a tagged fence, which may have been drawn
 * plain: once a frame, however many grammars came in it.
 */
function redrawFences(): void {
  if (redrawQueued) return;
  redrawQueued = true;
  requestAnimationFrame(() => {
    redrawQueued = false;
    if (log.querySelector("pre > code[class^='language-']")) renderAll();
    else for (const d of Array.from(log.querySelectorAll<HTMLDetailsElement>("details.tool-call[open]"))) if (d.querySelector(".diff.plain")) fillToolCall(d);
  });
}

function recolour(h: CodeHighlighter): void {
  h.setTheme(editorTheme);
  redrawFences();
}

void createCodeHighlighter(redrawFences).then(
  (h) => {
    highlighter = h;
    recolour(h);
  },
  (err) => console.error("code highlighting failed to load", err),
);

renderBar();
vscode.postMessage({ type: "ready" });
