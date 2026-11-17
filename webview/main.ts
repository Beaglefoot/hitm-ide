// The page both panels load. In the main conversation it renders entries, hover
// cards and diagrams, and lets the user start side discussions from a selection.
// In a side discussion it shows the passage and the Bring back and Merge buttons.

import mermaid from "mermaid";
import { answerCommand } from "../src/core/answer.ts";
import { findPassage } from "../src/core/passage.ts";
import { sentTexts, step, type Recall } from "../src/core/recall.ts";
import { createMarkup, type Markup } from "../src/core/markup.ts";
import type {
  Activity, Attachment, Costs, Decision, Entry, FromWebview, MarkupSettings, SideInfo, Snapshot, TermEntry, ToWebview, View,
} from "../src/core/types.ts";

interface PageState {
  draft?: string;
  /** Set in a side panel, so VS Code can restore it after a restart. */
  sideId?: number;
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
const composer = $<HTMLFormElement>("composer");
const stop = $<HTMLButtonElement>("stop");
const discussButton = $<HTMLButtonElement>("discuss");

let view: View = { kind: "main" };
let entries: Entry[] = [];
let snapshot: Snapshot = { sessionId: "", project: "", terms: [], decisions: [] };
let settings: MarkupSettings = { ticketUrl: "", ticketPrefixes: [] };
let markup: Markup = createMarkup(settings);
let sides: SideInfo[] = [];
let attachments: Attachment[] = [];
let costs: Costs = {};
let working: string | null = null;
let busy = false;
/** What the session has going on, for the activity spinner. */
let activity: Activity[] = [];
let thinking = false;
let pinned: HTMLElement | undefined;

const isSide = () => view.kind === "side";
const thisSide = () => (view.kind === "side" ? view.side : undefined);

function saveState(): void {
  vscode.setState({ draft: input.value, ...(thisSide() ? { sideId: thisSide()!.id } : {}) });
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

/** Every diagram type draws at its natural size; wide ones scroll instead of shrinking. */
const naturalSize = Object.fromEntries(
  ["flowchart", "sequence", "gantt", "journey", "timeline", "class", "state", "er", "pie", "quadrantChart",
    "xyChart", "requirement", "architecture", "mindmap", "kanban", "gitGraph", "sankey", "packet", "block", "radar"]
    .map((k) => [k, { useMaxWidth: false }]),
);

const dark = () => document.body.classList.contains("vscode-dark") || document.body.classList.contains("vscode-high-contrast");
mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: dark() ? "dark" : "default", ...naturalSize });

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Card text: [[T1]] reads as T1, since a card cannot nest cards. */
const plain = (text: string) => escapeHtml(text.replace(/\[\[([^\[\]\n]+)\]\]/g, "$1"));

/** A message as one line of plain text, cut to length. */
function excerpt(text: string, length: number): string {
  const line = text
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/\[\[([^\[\]\n]+)\]\]/g, "$1")
    .replace(/`|\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > length ? line.slice(0, length - 1) + "…" : line;
}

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
    if (!node.parentElement?.closest(".msg-n, .mermaid, details.attached")) nodes.push(node as Text);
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

function entryElement(entry: Entry): HTMLElement {
  const el = document.createElement("article");
  el.className = `entry ${entry.kind}`;
  el.dataset.id = entry.id;
  if (entry.n !== undefined) el.id = `m${entry.n}`;
  if (entry.kind === "tool") {
    el.innerHTML = `<span class="tool-name">${escapeHtml(entry.tool ?? "tool")}</span> <code>${escapeHtml(entry.text)}</code>`;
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
    el.innerHTML = markup.render(entry.text, snapshot, { spelling: entry.kind === "user" });
  }
  if (entry.n !== undefined) {
    const badge = document.createElement("button");
    badge.type = "button";
    badge.className = "msg-n";
    badge.dataset.n = String(entry.n);
    badge.title = `Cite M${entry.n} in your message`;
    badge.textContent = `M${entry.n}`;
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
        for (const e of s.entries) d.append(entryElement(e));
        el.append(d);
      }
    }
  }
  return el;
}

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
  thinking = list.some((a) => a.kind === "thinking");
  placeThinking();
  if (stick) log.scrollTop = log.scrollHeight;
  renderSpinner();
}

function renderAll(): void {
  const top = log.scrollTop;
  const stick = nearBottom();
  log.replaceChildren(...entries.map(entryElement));
  linkFiles(log);
  void drawDiagrams(log);
  if (!entries.length) {
    log.innerHTML = isSide()
      ? `<p class="empty">Ask about the passage above. The main discussion does not see this one unless you bring it back.</p>`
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
      const { svg } = await mermaid.render(`diagram-${++diagramCount}`, src);
      el.innerHTML = svg;
      if (el.scrollWidth > el.clientWidth + 4) {
        const hint = document.createElement("div");
        hint.className = "diagram-hint";
        hint.textContent = "Wider than the panel: scroll sideways, or click the diagram to fit it.";
        el.after(hint);
      }
    } catch (err) {
      el.classList.add("broken");
      el.innerHTML = `<div class="diagram-error">Diagram failed: ${escapeHtml(String((err as Error).message ?? err))}</div><pre><code>${escapeHtml(src)}</code></pre>`;
    }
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
bar.append(barInfo, spinner);

function renderSpinner(): void {
  spinner.hidden = !activity.length;
  spinnerCount.textContent = String(activity.length);
  spinner.setAttribute("aria-label", `${activity.length} running`);
  if (shown !== spinner || card.hidden) return;
  if (activity.length) {
    card.innerHTML = cardHtml(spinner);
    placeCard(spinner);
  } else closeCard();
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
  const decided = snapshot.decisions.length - openDecisions;
  const openTerms = snapshot.terms.filter((t) => t.status === "open").length;
  const settled = snapshot.terms.filter((t) => t.status === "settled").length;
  const session = snapshot.sessionId ? snapshot.sessionId.slice(0, 8) : "new";
  const folder = (snapshot.project ?? "").split("/").filter(Boolean).pop() ?? "";
  const side = thisSide();
  barInfo.innerHTML =
    (side
      ? `<span class="project">S${side.id} · side discussion · read-only · ${side.mode}</span>`
      : snapshot.noFolder
        ? `<span class="project warn" title="${escapeHtml(snapshot.project)}">no folder open: using ~</span>`
        : `<span class="project" title="${escapeHtml(snapshot.project)}">${escapeHtml(folder)}</span>` +
          `<span class="session" title="Session ${escapeHtml(snapshot.sessionId)}">session ${escapeHtml(session)}</span>`) +
    `<span class="count${openDecisions ? " open" : ""}">dec: ${openDecisions} open · ${decided} decided</span>` +
    `<span class="count${openTerms ? " open" : ""}">terms: ${openTerms} open · ${settled} settled</span>` +
    `<span class="busy"${working ? "" : " hidden"}>${escapeHtml(working ?? "")}</span>`;
}

/** The side panel's strip: the passage, and Bring back and Merge with their costs. */
function renderSidebar(): void {
  const side = thisSide();
  sidebar.hidden = !side;
  if (!side) return;
  const merged = side.status === "merged";
  const has = entries.some((e) => e.kind === "assistant");
  sidebar.innerHTML =
    `<blockquote class="side-quote">${escapeHtml(side.quote)}</blockquote>` +
    (merged
      ? `<p class="muted">Merged into the main discussion. This side discussion is closed.</p>`
      : `<div class="side-actions">` +
        `<button type="button" id="bring-back" ${has && !working ? "" : "disabled"} title="Claude writes a short summary, which you can edit before it goes out with your next main message. One extra request.">Bring back${costs.bringBack ? ` · ${escapeHtml(costs.bringBack)}` : ""}</button>` +
        `<button type="button" id="merge" class="secondary" ${has && !working ? "" : "disabled"} title="The whole side discussion goes out with your next main message, stays in the main context, and this side discussion closes.">Merge${costs.merge ? ` · ${escapeHtml(costs.merge)}` : ""}</button>` +
        `</div>`);
  composer.hidden = merged;
}

function renderAttachments(): void {
  attachmentsEl.hidden = isSide() || !attachments.length;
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

function termCard(t: TermEntry): string {
  const name = t.term || t.rec;
  const retired = t.words.filter((w) => w.toLowerCase() !== name.toLowerCase());
  const label = t.status === "settled" ? "settled" : t.status === "open" ? "open: recommended" : "dismissed";
  return (
    `<div class="card-head"><span class="card-key">T${t.id}</span><span class="badge ${t.status}">${label}</span></div>` +
    `<div class="card-title">${escapeHtml(name)}</div>` +
    `<p>${plain(t.idea)}</p>` +
    (retired.length
      ? `<p class="muted">${t.status === "settled" ? "Retired" : "Other words"}: ${retired.map((w) => `<code>${escapeHtml(w)}</code>`).join(", ")}</p>`
      : "")
  );
}

/**
 * An open decision: Agree (records the recommendation) and a box for another answer.
 * A decided one: Change answer, which shows the box filled with the current answer.
 */
function answerControls(d: Decision): string {
  const open = d.status === "open";
  const box =
    `<textarea class="answer" rows="2" data-id="${d.id}"${open ? "" : " hidden"} ` +
    `placeholder="${open && d.rec ? "Or your own answer" : "Your answer"}. Enter records it, Shift+Enter adds a line.">` +
    `${open ? "" : escapeHtml(d.answer)}</textarea>`;
  const buttons = open
    ? d.rec ? `<button type="button" data-action="agree" data-id="${d.id}">Agree</button>` : ""
    : `<button type="button" class="secondary" data-action="change">Change answer</button>`;
  return (buttons ? `<div class="card-actions">${buttons}</div>` : "") + box;
}

function cardHtml(el: HTMLElement): string {
  const { kind = "", key = "", line, url } = el.dataset;
  if (kind === "activity") return activityCard();
  if (kind === "term") {
    const t = term(key);
    return t ? termCard(t) : `<p>${escapeHtml(key)} is not in the term list.</p>`;
  }
  if (kind === "retired") {
    const t = term(key);
    if (!t) return "";
    return (
      `<div class="card-head"><span class="badge retired">retired word</span></div>` +
      `<p>Use <strong>${escapeHtml(t.term)}</strong> (T${t.id}) instead of <code>${escapeHtml(el.textContent ?? "")}</code>.</p>` +
      `<p class="muted">${plain(t.idea)}</p>`
    );
  }
  if (kind === "decision") {
    const d = snapshot.decisions.find((x) => `D${x.id}` === key);
    if (!d) return `<p>${escapeHtml(key)} is not in this session's ledger.</p>`;
    return (
      `<div class="card-head"><span class="card-key">${key}</span><span class="badge ${d.status}">${d.status}</span></div>` +
      `<div class="card-title">${plain(d.text)}</div>` +
      (d.rec ? `<p><span class="muted">Recommended:</span> ${plain(d.rec)}</p>` : "") +
      (d.answer ? `<p><span class="muted">Agreed:</span> ${plain(d.answer)}</p>` : "") +
      answerControls(d)
    );
  }
  if (kind === "message") {
    const n = Number(key.slice(1));
    const at = entries.findIndex((e) => e.n === n);
    if (at < 0) return `<p>${escapeHtml(key)} is not in ${isSide() ? "this side discussion" : "the panel's history"}.</p>`;
    // The answer: Claude's first reply after the message, before the next one.
    let answer: Entry | undefined;
    for (const e of entries.slice(at + 1)) {
      if (e.kind === "user") break;
      if (e.kind === "assistant") {
        answer = e;
        break;
      }
    }
    return (
      `<div class="card-head"><span class="card-key">${key}</span><span class="badge">your message</span></div>` +
      `<p>${escapeHtml(excerpt(entries[at].text, 200))}</p>` +
      (answer ? `<p><span class="muted">Answer:</span> ${escapeHtml(excerpt(answer.text, 200))}</p>` : "") +
      `<p class="muted">Click to scroll to it.</p>`
    );
  }
  if (kind === "side") {
    const s = sides.find((x) => `S${x.id}` === key) ?? (thisSide() && `S${thisSide()!.id}` === key ? thisSide() : undefined);
    if (!s) return `<p>${escapeHtml(key)}: a side discussion. Click to open it.</p>`;
    // Over the passage itself, quoting it again would say nothing.
    const onPassage = el.matches("mark.side-anchor");
    return (
      `<div class="card-head"><span class="card-key">${key}</span><span class="badge ${s.status === "merged" ? "decided" : "open"}">${s.status}</span><span class="badge">${s.mode}</span></div>` +
      `<p>${onPassage ? "A side discussion about this passage." : `«${escapeHtml(excerpt(s.quote, 200))}»`}</p>` +
      `<p class="muted">${s.messages} messages. Click to open it.</p>`
    );
  }
  if (kind === "ticket") {
    return (
      `<div class="card-head"><span class="card-key">${escapeHtml(key)}</span><span class="badge">ticket</span></div>` +
      `<p class="muted">${url ? "Click to open it in the browser." : "Set <code>hitm.ticketUrl</code> to link tickets."}</p>`
    );
  }
  if (kind === "path") {
    return (
      `<div class="card-head"><span class="badge">file</span></div>` +
      `<p><code>${escapeHtml(key)}${line ? `:${line}` : ""}</code></p><p class="muted">Click to open it in the editor.</p>`
    );
  }
  return `<p>No term or decision named <strong>${escapeHtml(key)}</strong>.</p>`;
}

/** The reference the card is showing, so the card can be placed again when it grows. */
let shown: HTMLElement | undefined;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

function placeCard(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const width = Math.min(360, window.innerWidth - 16);
  card.style.width = `${width}px`;
  card.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
  const below = r.bottom + 6;
  const height = card.offsetHeight;
  card.style.top = `${below + height < window.innerHeight ? below : Math.max(8, r.top - height - 6)}px`;
}

function showCard(el: HTMLElement): void {
  clearTimeout(hideTimer);
  const html = cardHtml(el);
  if (!html) return;
  shown = el;
  card.innerHTML = html;
  card.hidden = false;
  placeCard(el);
}

function hideCard(): void {
  clearTimeout(hideTimer);
  if (!pinned) card.hidden = true;
}

function closeCard(): void {
  pinned = undefined;
  hideCard();
}

/** Hides the card after a moment, so the pointer can cross the gap from a reference to it. */
function hideSoon(): void {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hideCard, 250);
}

const refOf = (target: EventTarget | null) => (target as HTMLElement | null)?.closest?.<HTMLElement>(".ref") ?? undefined;
/** What shows a card under the pointer: a reference, or else a side discussion's passage. */
const hoverOf = (target: EventTarget | null) =>
  refOf(target) ?? (target as HTMLElement | null)?.closest?.<HTMLElement>("mark.side-anchor") ?? undefined;

for (const area of [log, attachmentsEl, bar]) {
  area.addEventListener("mouseover", (e) => {
    const el = hoverOf(e.target);
    if (el && !pinned) showCard(el);
  });
  area.addEventListener("mouseout", (e) => {
    if (hoverOf(e.target) && !hoverOf(e.relatedTarget)) hideSoon();
  });
}
for (const area of [log, bar]) {
  area.addEventListener("focusin", (e) => {
    const ref = refOf(e.target);
    if (ref) showCard(ref);
  });
  area.addEventListener("focusout", (e) => {
    if (!card.contains(e.relatedTarget as Node | null)) hideCard();
  });
}

// The pointer over the card keeps it open, so its buttons can be reached.
card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
card.addEventListener("mouseleave", (e) => {
  if (!hoverOf(e.relatedTarget)) hideSoon();
});
// Typing in the card pins it, so it stays until the answer is sent or dismissed.
card.addEventListener("focusin", () => {
  if (shown) pinned = shown;
});

/** Records an answer the way `/dec N …` typed in the composer would. */
function answer(id: number, text: string): void {
  const line = answerCommand(id, text);
  if (!line) return;
  vscode.postMessage({ type: "send", text: line });
  closeCard();
}

card.addEventListener("click", (e) => {
  const button = (e.target as HTMLElement).closest?.<HTMLElement>("button[data-action]");
  if (!button) return;
  if (button.dataset.action === "stop-task") {
    button.setAttribute("disabled", "");
    button.textContent = "Stopping…";
    vscode.postMessage({ type: "stopTask", id: button.dataset.id ?? "" });
  } else if (button.dataset.action === "agree") {
    const d = snapshot.decisions.find((x) => x.id === Number(button.dataset.id));
    if (d?.rec) answer(d.id, d.rec);
  } else if (button.dataset.action === "change") {
    const box = card.querySelector<HTMLTextAreaElement>("textarea.answer");
    if (!box) return;
    button.hidden = true;
    box.hidden = false;
    if (shown) placeCard(shown);
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }
});
card.addEventListener("keydown", (e) => {
  const box = (e.target as HTMLElement).closest?.<HTMLTextAreaElement>("textarea.answer");
  if (e.key === "Escape") {
    e.preventDefault();
    closeCard();
  } else if (box && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    answer(Number(box.dataset.id), box.value);
  }
});

function activate(ref: HTMLElement): void {
  const { kind, key = "", line, url } = ref.dataset;
  if (kind === "path") vscode.postMessage({ type: "openFile", path: key, line: line ? Number(line) : undefined });
  else if (kind === "message") scrollToMessage(Number(key.slice(1)));
  else if (kind === "side") {
    pinned = undefined;
    card.hidden = true;
    vscode.postMessage({ type: "openSide", id: Number(key.slice(1)) });
  } else if (kind === "ticket" && url) vscode.postMessage({ type: "openUrl", url });
  else {
    // Terms and decisions: pin the card so it can be read and copied.
    pinned = pinned === ref ? undefined : ref;
    if (pinned) showCard(ref);
    else hideCard();
  }
}

function scrollToMessage(n: number): void {
  const target = document.getElementById(`m${n}`);
  if (!target) return;
  pinned = undefined;
  card.hidden = true;
  target.scrollIntoView({ block: "center", behavior: "smooth" });
  target.classList.remove("flash");
  void target.offsetWidth; // restart the animation when the same message is cited twice
  target.classList.add("flash");
}

/** Inserts [[M<n>]] at the cursor in the composer. */
function cite(n: number): void {
  const ref = `[[M${n}]] `;
  const at = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, at);
  const pad = before && !/\s$/.test(before) ? " " : "";
  input.value = before + pad + ref + input.value.slice(input.selectionEnd ?? at);
  const caret = at + pad.length + ref.length;
  input.focus();
  input.setSelectionRange(caret, caret);
  saveState();
}

document.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const ref = refOf(target);
  if (ref) return activate(ref);
  const badge = target.closest?.(".msg-n") as HTMLElement | null;
  if (badge) return cite(Number(badge.dataset.n));
  const anchor = target.closest?.("mark.side-anchor") as HTMLElement | null;
  if (anchor && window.getSelection()?.isCollapsed) return vscode.postMessage({ type: "openSide", id: Number(anchor.dataset.side) });
  if (target.id === "bring-back") return vscode.postMessage({ type: "bringBack" });
  if (target.id === "merge") return vscode.postMessage({ type: "merge" });
  const diagram = target.closest?.(".mermaid:not(.broken)") as HTMLElement | null;
  if (diagram) {
    diagram.classList.toggle("fit");
    return;
  }
  const link = target.closest?.("a[href]") as HTMLAnchorElement | null;
  if (link) {
    e.preventDefault();
    vscode.postMessage({ type: "openUrl", url: link.href });
    return;
  }
  if (pinned && !card.contains(target)) {
    pinned = undefined;
    hideCard();
  }
});
log.addEventListener("keydown", (e) => {
  const ref = refOf(e.target);
  if (ref && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    activate(ref);
  }
  if (e.key === "Escape") {
    pinned = undefined;
    hideCard();
  }
});
log.addEventListener("scroll", () => {
  // A reply arriving scrolls the log; an answer being typed in the card stays, and
  // so does the spinner's card, which is not in the log.
  if (shown !== spinner && !card.contains(document.activeElement)) {
    pinned = undefined;
    card.hidden = true;
  }
  discussButton.hidden = true;
});

// --- side discussions from a selection -------------------------------------------

let selected: { entryId: string; quote: string } | undefined;

function onSelection(): void {
  discussButton.hidden = true;
  selected = undefined;
  if (isSide()) return;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const entry = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(".entry.assistant, .entry.user");
  const quote = sel.toString().trim();
  if (!entry?.dataset.id || quote.length < 2 || !log.contains(entry)) return;
  selected = { entryId: entry.dataset.id, quote };
  const r = range.getBoundingClientRect();
  discussButton.textContent = `Discuss${costs.discuss ? ` · ${costs.discuss}` : ""}`;
  discussButton.title = "Open a read-only side discussion about the selected text. The main discussion stays where it is.";
  discussButton.hidden = false;
  const width = discussButton.offsetWidth;
  discussButton.style.left = `${Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))}px`;
  discussButton.style.top = `${Math.min(r.bottom + 6, window.innerHeight - 40)}px`;
}

log.addEventListener("mouseup", () => setTimeout(onSelection, 0));
log.addEventListener("keyup", (e) => {
  if (e.shiftKey) onSelection();
});
document.addEventListener("selectionchange", () => {
  if (window.getSelection()?.isCollapsed) discussButton.hidden = true;
});
// Keep the selection when the button is pressed.
discussButton.addEventListener("mousedown", (e) => e.preventDefault());
discussButton.addEventListener("click", () => {
  if (!selected) return;
  vscode.postMessage({ type: "discuss", ...selected });
  window.getSelection()?.removeAllRanges();
  discussButton.hidden = true;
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

input.value = vscode.getState()?.draft ?? "";
input.addEventListener("input", () => {
  recall = { at: null, draft: "" };
  if (suggestion) setSuggestion("");
  saveState();
});
input.addEventListener("keydown", (e) => {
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
  saveState();
});
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  if (!text.trim()) return;
  vscode.postMessage({ type: "send", text });
  input.value = "";
  recall = { at: null, draft: "" };
  setSuggestion("");
  saveState();
  log.scrollTop = log.scrollHeight;
});
stop.addEventListener("click", () => vscode.postMessage({ type: "interrupt" }));

// --- messages from the extension ------------------------------------------------

function setView(next: View): void {
  view = next;
  saveState();
  setSuggestion(suggestion);
}

window.addEventListener("message", (event: MessageEvent<ToWebview>) => {
  const m = event.data;
  switch (m.type) {
    case "init":
      setView(m.view);
      entries = m.entries;
      snapshot = m.snapshot;
      settings = m.settings;
      sides = m.sides;
      attachments = m.attachments;
      costs = m.costs;
      markup = createMarkup(settings);
      setBusy(m.busy);
      renderSidebar();
      renderAttachments();
      renderAll();
      setActivity(m.activity);
      log.scrollTop = log.scrollHeight;
      break;
    case "entry":
      if (!entries.length) log.replaceChildren();
      entries.push(m.entry);
      append(m.entry);
      if (isSide()) renderSidebar();
      break;
    case "snapshot":
      snapshot = m.snapshot;
      renderBar();
      renderAll();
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
      break;
    case "sides":
      sides = m.sides;
      setView(m.view);
      renderBar();
      renderSidebar();
      renderAll();
      break;
    case "attachments":
      attachments = m.attachments;
      renderAttachments();
      break;
    case "costs":
      costs = m.costs;
      renderSidebar();
      break;
    case "working":
      working = m.label;
      renderBar();
      renderSidebar();
      break;
    case "clear":
      setSuggestion("");
      entries = [];
      setActivity([]);
      sides = [];
      attachments = [];
      renderAttachments();
      renderAll();
      break;
  }
});

renderBar();
vscode.postMessage({ type: "ready" });
