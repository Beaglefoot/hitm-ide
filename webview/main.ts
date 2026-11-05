// The conversation panel's page: renders entries, hover cards and diagrams,
// and sends what the user types to the extension.

import mermaid from "mermaid";
import { createMarkup, type Markup } from "../src/core/markup.ts";
import type { Entry, FromWebview, MarkupSettings, Snapshot, TermEntry, ToWebview } from "../src/core/types.ts";

declare function acquireVsCodeApi(): {
  postMessage(message: FromWebview): void;
  getState(): { draft?: string } | undefined;
  setState(state: { draft?: string }): void;
};

const vscode = acquireVsCodeApi();
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const log = $<HTMLElement>("log");
const bar = $<HTMLElement>("bar");
const card = $<HTMLDivElement>("card");
const input = $<HTMLTextAreaElement>("input");
const composer = $<HTMLFormElement>("composer");
const stop = $<HTMLButtonElement>("stop");

let entries: Entry[] = [];
let snapshot: Snapshot = { sessionId: "", project: "", terms: [], decisions: [] };
let settings: MarkupSettings = { ticketUrl: "", ticketPrefixes: [] };
let markup: Markup = createMarkup(settings);
let busy = false;
let pinned: HTMLElement | undefined;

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

// --- entries -------------------------------------------------------------------

function entryElement(entry: Entry): HTMLElement {
  const el = document.createElement("article");
  el.className = `entry ${entry.kind}`;
  el.dataset.id = entry.id;
  if (entry.n !== undefined) el.id = `m${entry.n}`;
  if (entry.kind === "tool") {
    el.innerHTML = `<span class="tool-name">${escapeHtml(entry.tool ?? "tool")}</span> <code>${escapeHtml(entry.text)}</code>`;
  } else if (entry.kind === "error" || entry.kind === "status") {
    el.textContent = entry.text;
  } else {
    el.innerHTML = markup.render(entry.text, snapshot);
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
  return el;
}

function nearBottom(): boolean {
  return log.scrollHeight - log.scrollTop - log.clientHeight < 80;
}

function append(entry: Entry): void {
  const stick = nearBottom();
  const el = entryElement(entry);
  log.appendChild(el);
  linkFiles(el);
  void drawDiagrams(el);
  if (stick) log.scrollTop = log.scrollHeight;
}

function renderAll(): void {
  const top = log.scrollTop;
  const stick = nearBottom();
  log.replaceChildren(...entries.map(entryElement));
  linkFiles(log);
  void drawDiagrams(log);
  log.scrollTop = stick ? log.scrollHeight : top;
  if (!entries.length) {
    log.innerHTML = `<p class="empty">Ask Claude something. References like [[T1]] and [[D3]] in replies get hover cards.</p>`;
  }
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

function renderBar(): void {
  const openDecisions = snapshot.decisions.filter((d) => d.status === "open").length;
  const decided = snapshot.decisions.length - openDecisions;
  const openTerms = snapshot.terms.filter((t) => t.status === "open").length;
  const settled = snapshot.terms.filter((t) => t.status === "settled").length;
  const session = snapshot.sessionId ? snapshot.sessionId.slice(0, 8) : "new";
  const folder = (snapshot.project ?? "").split("/").filter(Boolean).pop() ?? "";
  bar.innerHTML =
    (snapshot.noFolder
      ? `<span class="project warn" title="${escapeHtml(snapshot.project)}">no folder open: using ~</span>`
      : `<span class="project" title="${escapeHtml(snapshot.project)}">${escapeHtml(folder)}</span>`) +
    `<span class="session" title="Session ${escapeHtml(snapshot.sessionId)}">session ${escapeHtml(session)}</span>` +
    `<span class="count${openDecisions ? " open" : ""}">dec: ${openDecisions} open · ${decided} decided</span>` +
    `<span class="count${openTerms ? " open" : ""}">terms: ${openTerms} open · ${settled} settled</span>` +
    `<span class="busy"${busy ? "" : " hidden"}>Claude is working…</span>`;
}

function setBusy(value: boolean): void {
  busy = value;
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

function cardHtml(el: HTMLElement): string {
  const { kind = "", key = "", line, url } = el.dataset;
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
      (d.status === "open" ? `<p class="muted">Answer with <code>/dec ${d.id} …</code></p>` : "")
    );
  }
  if (kind === "message") {
    const n = Number(key.slice(1));
    const at = entries.findIndex((e) => e.n === n);
    if (at < 0) return `<p>${escapeHtml(key)} is not in the panel's history.</p>`;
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

function showCard(el: HTMLElement): void {
  const html = cardHtml(el);
  if (!html) return;
  card.innerHTML = html;
  card.hidden = false;
  const r = el.getBoundingClientRect();
  const width = Math.min(360, window.innerWidth - 16);
  card.style.width = `${width}px`;
  card.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
  const below = r.bottom + 6;
  const height = card.offsetHeight;
  card.style.top = `${below + height < window.innerHeight ? below : Math.max(8, r.top - height - 6)}px`;
}

function hideCard(): void {
  if (!pinned) card.hidden = true;
}

const refOf = (target: EventTarget | null) => (target as HTMLElement | null)?.closest?.<HTMLElement>(".ref") ?? undefined;

log.addEventListener("mouseover", (e) => {
  const ref = refOf(e.target);
  if (ref && !pinned) showCard(ref);
});
log.addEventListener("mouseout", (e) => {
  if (refOf(e.target) && !refOf(e.relatedTarget)) hideCard();
});
log.addEventListener("focusin", (e) => {
  const ref = refOf(e.target);
  if (ref) showCard(ref);
});
log.addEventListener("focusout", () => hideCard());

function activate(ref: HTMLElement): void {
  const { kind, key = "", line, url } = ref.dataset;
  if (kind === "path") vscode.postMessage({ type: "openFile", path: key, line: line ? Number(line) : undefined });
  else if (kind === "message") scrollToMessage(Number(key.slice(1)));
  else if (kind === "ticket" && url) vscode.postMessage({ type: "openUrl", url });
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
  vscode.setState({ draft: input.value });
}

document.addEventListener("click", (e) => {
  const ref = refOf(e.target);
  if (ref) return activate(ref);
  const badge = (e.target as HTMLElement).closest?.(".msg-n") as HTMLElement | null;
  if (badge) return cite(Number(badge.dataset.n));
  const diagram = (e.target as HTMLElement).closest?.(".mermaid:not(.broken)") as HTMLElement | null;
  if (diagram) {
    diagram.classList.toggle("fit");
    return;
  }
  const link = (e.target as HTMLElement).closest?.("a[href]") as HTMLAnchorElement | null;
  if (link) {
    e.preventDefault();
    vscode.postMessage({ type: "openUrl", url: link.href });
    return;
  }
  if (pinned && !card.contains(e.target as Node)) {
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
  pinned = undefined;
  card.hidden = true;
});

// --- composer ------------------------------------------------------------------

input.value = vscode.getState()?.draft ?? "";
input.addEventListener("input", () => vscode.setState({ draft: input.value }));
input.addEventListener("keydown", (e) => {
  // isComposing: Enter that confirms an IME word must not send.
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    composer.requestSubmit();
  }
});
composer.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value;
  if (!text.trim()) return;
  vscode.postMessage({ type: "send", text });
  input.value = "";
  vscode.setState({ draft: "" });
  log.scrollTop = log.scrollHeight;
});
stop.addEventListener("click", () => vscode.postMessage({ type: "interrupt" }));

// --- messages from the extension ------------------------------------------------

window.addEventListener("message", (event: MessageEvent<ToWebview>) => {
  const m = event.data;
  switch (m.type) {
    case "init":
      entries = m.entries;
      snapshot = m.snapshot;
      settings = m.settings;
      markup = createMarkup(settings);
      setBusy(m.busy);
      renderAll();
      log.scrollTop = log.scrollHeight;
      break;
    case "entry":
      if (!entries.length) log.replaceChildren();
      entries.push(m.entry);
      append(m.entry);
      break;
    case "snapshot":
      snapshot = m.snapshot;
      renderBar();
      renderAll();
      break;
    case "busy":
      setBusy(m.busy);
      break;
    case "files":
      for (const [name, path] of Object.entries(m.found)) files.set(name, path);
      linkFiles(log);
      break;
    case "clear":
      entries = [];
      renderAll();
      break;
  }
});

renderBar();
vscode.postMessage({ type: "ready" });
