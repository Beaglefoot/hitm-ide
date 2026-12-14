// The sidebar page: the listed conversation's decisions, the project's ADRs, its
// terms, the tickets the conversation cites and its side discussions, in folding
// sections; or, while a file's tab has the focus, what that file holds instead
// (P96). Hovering a row shows the same card as in the conversation, at once; its
// buttons work the same way.

import { placesHere, type FileDocument, type FileSection, type FileTerm, type FileTicket } from "../src/core/fileItems.ts";
import { decisionRows, sideRows, termRows } from "../src/core/lists.ts";
import type { CodeNamesMessage, Decision, DocItem, FromSidebar, SideInfo, TermEntry, TicketCard, ToSidebar } from "../src/core/types.ts";
import { applyTermColours, documentCard, termKey, escapeHtml, excerpt, plain, sideCard } from "./cards.ts";
import { Hover, LIST_HOVER_DELAY } from "./hover.ts";
import { row, rowCard, ticketLook, ticketUrlOf } from "./rows.ts";

interface PageState {
  /** Sections and groups folded by the user. */
  folded: string[];
}

declare function acquireVsCodeApi(): {
  postMessage(message: FromSidebar): void;
  getState(): PageState | undefined;
  setState(state: PageState): void;
};

const vscode = acquireVsCodeApi();
const lists = document.getElementById("lists")!;
const card = document.getElementById("card")!;

let state: ToSidebar | undefined;
let tickets = new Map<string, TicketCard>();
let decisionFiles = new Map<string, DocItem>();
const saved = vscode.getState();
/** Folded by default: the decided and promoted decisions, the ADRs not cited, the settled terms and the merged side discussions. */
const folded = new Set<string>(saved?.folded ?? ["decided", "promoted", "uncited-adrs", "settled", "merged"]);
const save = () => vscode.setState({ folded: [...folded] });

const urlOf = (key: string) => (state ? ticketUrlOf({ ...state, tickets }, key) : undefined);

// --- rows -------------------------------------------------------------------------

function decisionRow(d: Decision): string {
  const open = d.status === "open";
  return row(
    { kind: "decision", key: `D${d.id}`, path: `D${d.id}` },
    {
      icon: open ? "dot-open" : "dot-done",
      label: `<span class="key">D${d.id}:</span> ${plain(d.text)}`,
    },
  );
}

function termRow(t: TermEntry): string {
  const open = t.status === "open";
  return row(
    { kind: "term", key: `T${t.id}`, path: `T${t.id}` },
    {
      icon: open ? "term-open" : "term-settled",
      label: escapeHtml(open ? t.rec || t.idea : t.term),
    },
  );
}

function sideRow(s: SideInfo): string {
  return row(
    { kind: "side", key: `S${s.id}`, path: `S${s.id}` },
    {
      icon: s.status === "open" ? "dot-open" : "dot-done",
      label: `<span class="key">S${s.id}:</span> ${escapeHtml(excerpt(s.quote, 120))}`,
    },
  );
}

/**
 * An ADR's row: its id and title, a filled dot while it stands, a dashed one once
 * replaced. ENTRY is the message that last cites it, for Go to in its card.
 */
function adrRow(key: string, entry?: string): string {
  const item = decisionFiles.get(key);
  const d = item?.decision;
  if (!item || !d) return "";
  return row(
    { kind: "adr", key, path: entry ? key : `~${key}`, ...(entry ? { entry } : {}) },
    {
      icon: d.replaced ? "status-todo stub" : "status-done",
      label: `<span class="key">ADR ${escapeHtml(d.id)}</span>`,
      desc: escapeHtml(item.text),
    },
  );
}

/**
 * A ticket's row. Its links are in its card and its graph, not opened in the list.
 * Its card has Go to when it is a ticket this conversation cites.
 */
function ticketRow(key: string, path: string, cited: boolean): string {
  const t = tickets.get(key);
  return row({ kind: "ticket", key, path, cited }, { ...ticketLook(t), label: `<span class="key">${escapeHtml(t?.label ?? key)}</span>` });
}

/** A term the focused file uses: its name, flagged when the file has a word it retired; a click goes to the first place. */
function fileTermRow(f: FileTerm): string {
  const t = f.entry;
  const open = t.status === "open";
  return row(
    { kind: "term", key: `T${t.id}`, path: `file:T${t.id}`, line: f.line },
    {
      icon: open ? "term-open" : "term-settled",
      label: escapeHtml(open ? t.rec || t.idea : t.term) + (f.retired ? ` <span class="retired-here">retired word</span>` : ""),
      desc: placesHere(f.places),
    },
  );
}

/** An ADR or another document reference the focused file cites. */
function fileDocumentRow(f: FileDocument): string {
  const d = f.item.decision;
  return row(
    { kind: d ? "adr" : "document", key: f.item.key, path: `file:${f.item.key}`, line: f.line },
    {
      icon: d ? (d.replaced ? "status-todo stub" : "status-done") : "none",
      label: `<span class="key">${escapeHtml(d ? `ADR ${d.id}` : f.item.key)}</span> ${escapeHtml(f.item.text)}`,
      desc: placesHere(f.places),
    },
  );
}

function fileTicketRow(f: FileTicket): string {
  const t = tickets.get(f.key);
  const look = ticketLook(t);
  return row(
    { kind: "ticket", key: f.key, path: `file:${f.key}`, line: f.line },
    { ...look, label: `<span class="key">${escapeHtml(t?.label ?? f.key)}</span>`, desc: `${placesHere(f.places)} · ${look.desc}` },
  );
}

/**
 * What the focused file holds, alone (P96): its name where a conversation's title
 * goes, then the ADRs it cites; the terms it uses, Open and Settled as the
 * conversation's are, those with a retired word first in Settled; the other
 * document references; and the tickets, Mentioned and Unmentioned as the
 * conversation's are.
 */
function fileLists(f: FileSection): string {
  const adrs = f.documents.filter((d) => d.item.decision);
  const docs = f.documents.filter((d) => !d.item.decision);
  const open = f.terms.filter((t) => t.entry.status === "open");
  const settled = f.terms.filter((t) => t.entry.status !== "open");
  const unmentioned = f.unmentioned.map((k) => ticketRow(k, `file:~${k}`, false));
  const sections = [
    adrs.length ? section("file-adrs", "ADRs", adrs.map(fileDocumentRow).join(""), "") : "",
    f.terms.length
      ? section(
          "file-terms",
          "Terms",
          group("file-open-terms", "Open", open.length, open.map(fileTermRow).join("")) +
            group("file-settled", "Settled", settled.length, settled.map(fileTermRow).join("")),
          "",
        )
      : "",
    docs.length ? section("file-documents", "Documents", docs.map(fileDocumentRow).join(""), "") : "",
    f.tickets.length
      ? section(
          "file-tickets",
          "Tickets",
          group("file-mentioned", "Mentioned", f.tickets.length, f.tickets.map(fileTicketRow).join("")) +
            group("file-unmentioned", "Unmentioned", unmentioned.length, unmentioned.join("")),
          "",
        )
      : "",
  ].join("");
  return (
    `<div class="list-title" title="${escapeHtml(f.path)}">${escapeHtml(f.name)}</div>` +
    (sections || `<p class="empty">No terms or references in this file.</p>`)
  );
}

function group(id: string, title: string, count: number, body: string): string {
  if (!count) return "";
  const shut = folded.has(id);
  return (
    `<div class="group"><button type="button" class="group-head" data-fold="${id}" aria-expanded="${!shut}">` +
    `<span class="twisty">${shut ? "▸" : "▾"}</span>${title} · ${count}</button>` +
    `<div class="group-body"${shut ? " hidden" : ""}>${body}</div></div>`
  );
}

function section(id: string, title: string, body: string, empty: string): string {
  const shut = folded.has(id);
  return (
    `<section><button type="button" class="section-head" data-fold="${id}" aria-expanded="${!shut}">` +
    `<span class="twisty">${shut ? "▸" : "▾"}</span>${title}</button>` +
    `<div class="section-body"${shut ? " hidden" : ""}>${body || `<p class="empty">${empty}</p>`}</div></section>`
  );
}

function render(): void {
  if (!state) return;
  const focusPath = (document.activeElement as HTMLElement | null)?.dataset?.path;
  // ADR 20261214-142007: a file's tab has the focus, so the file alone, nothing of the conversation.
  if (state.file) {
    lists.innerHTML = fileLists(state.file);
    keepPlace(focusPath);
    return;
  }
  if (!state.open) {
    hover.close();
    lists.innerHTML =
      `<div class="welcome"><p>The open conversation's decisions, terms and tickets show here.</p>` +
      `<button type="button" data-do="open-conversation">Open conversation</button></div>`;
    return;
  }
  const d = decisionRows(state.snapshot);
  const t = termRows(state.snapshot);
  const s = sideRows(state.sides);
  const a = state.adrs;
  lists.innerHTML =
    `<div class="list-title" title="${escapeHtml(state.title)}">${escapeHtml(state.title)}</div>` +
    section(
      "decisions",
      "Decisions",
      group("open-decisions", "Open", d.open.length, d.open.map(decisionRow).join("")) +
        group("decided", "Decided", d.decided.length, d.decided.map(decisionRow).join("")) +
        group("promoted", "Promoted", d.promoted.length, d.promoted.map(decisionRow).join("")),
      "No decisions in this session yet.",
    ) +
    (a.cited.length || a.uncited.length
      ? section(
          "adrs",
          "ADRs",
          group("cited-adrs", "Cited", a.cited.length, a.cited.map((c) => adrRow(c.key, c.entryId)).join("")) +
            group("uncited-adrs", "Not cited", a.uncited.length, a.uncited.map((k) => adrRow(k)).join("")),
          "",
        )
      : "") +
    section(
      "terms",
      "Terms",
      group("open-terms", "Open", t.open.length, t.open.map(termRow).join("")) + group("settled", "Settled", t.settled.length, t.settled.map(termRow).join("")),
      "No terms yet. Claude proposes one when two words name the same idea.",
    ) +
    section(
      "tickets",
      "Tickets",
      group("mentioned", "Mentioned", state.ticketKeys.length, state.ticketKeys.map((k) => ticketRow(k, k, true)).join("")) +
        group(
          "unmentioned",
          "Unmentioned",
          state.unmentionedKeys.length,
          state.unmentionedKeys.map((k) => ticketRow(k, `~${k}`, false)).join(""),
        ),
      "No tickets cited yet. Keys like PLT-123 in the conversation show here.",
    ) +
    section(
      "sides",
      "Side discussions",
      group("open-sides", "Open", s.open.length, s.open.map(sideRow).join("")) + group("merged", "Merged", s.merged.length, s.merged.map(sideRow).join("")),
      "No side discussions yet. Select text in a reply and press Discuss.",
    );
  keepPlace(focusPath);
}

/** Keeps focus and an open card on the same row after the lists are redrawn; FOCUSPATH is the row that had the focus. */
function keepPlace(focusPath: string | undefined): void {
  const find = (path?: string) => (path ? lists.querySelector<HTMLElement>(`.row[data-path="${CSS.escape(path)}"]`) ?? undefined : undefined);
  find(focusPath)?.focus();
  const again = find(hover.shown?.dataset.path);
  if (again) {
    if (hover.pinned) hover.pinned = again;
    hover.shown = again;
    hover.refresh();
  } else if (hover.shown && !hover.shown.isConnected && !card.contains(document.activeElement)) hover.close();
}

// --- cards ------------------------------------------------------------------------

function content(el: HTMLElement): string {
  if (!state) return "";
  if (el.dataset.kind === "side") {
    const s = state.sides.find((x) => `S${x.id}` === el.dataset.key);
    return s ? sideCard(s, { click: "Click to open it.", button: "goto" }) : "";
  }
  const inFile = (key: string) => state?.file?.documents.find((d) => d.item.key === key)?.item;
  const lookup = (key: string) => decisionFiles.get(key) ?? inFile(key);
  if (el.dataset.kind === "document") {
    const item = inFile(el.dataset.key ?? "");
    return item ? documentCard(item, lookup) : "";
  }
  if (el.dataset.kind === "adr") {
    const item = lookup(el.dataset.key ?? "");
    if (!item) return "";
    const goto = el.dataset.entry ? `<div class="card-actions"><button type="button" class="secondary" data-action="goto-entry" data-entry="${escapeHtml(el.dataset.entry)}">Go to</button></div>` : "";
    return documentCard(item, lookup) + goto;
  }
  // A term the file uses that the conversation's list does not have, as when no conversation is open.
  const known = new Set(state.snapshot.terms.map((t) => t.id));
  const terms = [...state.snapshot.terms, ...(state.file?.terms ?? []).map((f) => f.entry).filter((t) => !known.has(t.id))];
  return rowCard(el, { ...state, snapshot: { ...state.snapshot, terms }, tickets, documents: lookup, codeNames: hover.codeNames });
}

const rowOf = (node: EventTarget | null) => (node as HTMLElement | null)?.closest?.<HTMLElement>(".row") ?? undefined;

const hover = new Hover({
  card,
  target: rowOf,
  content,
  decision: (id) => state?.snapshot.decisions.find((d) => d.id === id),
  post: (m) => vscode.postMessage(m),
  action(action, button) {
    if (action === "goto-ticket") {
      hover.close();
      vscode.postMessage({ type: "revealTicket", key: button.dataset.key ?? "" });
    } else if (action === "goto-entry") {
      hover.close();
      vscode.postMessage({ type: "revealEntry", entryId: button.dataset.entry ?? "" });
    } else if (action === "goto-side") {
      hover.close();
      vscode.postMessage({ type: "revealSide", id: Number(button.dataset.id) });
    }
  },
});
hover.watch(lists, { focus: true, delay: LIST_HOVER_DELAY });
hover.closeOnScroll();

// --- actions ----------------------------------------------------------------------

function toggle(set: Set<string>, id: string): void {
  if (set.has(id)) set.delete(id);
  else set.add(id);
  save();
  render();
}

/** What clicking a row, or Enter on it, does. A pinned card lets go, as a click elsewhere would. */
function activate(el: HTMLElement): void {
  const { kind, key = "" } = el.dataset;
  const pinnedHere = hover.pinned === el;
  if (hover.pinned) hover.close();
  // A row of the focused file's section: the file, at the item's first place.
  if (el.dataset.line && state?.file) {
    vscode.postMessage({ type: "openFile", path: state.file.path, line: Number(el.dataset.line) });
    return;
  }
  if (kind === "term") {
    if (!pinnedHere) hover.togglePin(el);
    return;
  }
  if (kind === "decision") vscode.postMessage({ type: "revealDecision", id: Number(key.slice(1)) });
  else if (kind === "adr") {
    const item = decisionFiles.get(key);
    if (item) vscode.postMessage({ type: "openFile", path: item.path, line: item.line });
  }
  else if (kind === "side") vscode.postMessage({ type: "openSide", id: Number(key.slice(1)) });
  else if (kind === "ticket") {
    const url = urlOf(key);
    if (url) vscode.postMessage({ type: "openUrl", url });
    // With nowhere to open, a click pins the card, as for a term.
    else if (!pinnedHere) hover.togglePin(el);
  }
}

lists.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;
  const fold = target.closest<HTMLElement>("[data-fold]");
  if (fold) return toggle(folded, fold.dataset.fold!);
  const button = target.closest<HTMLElement>("button[data-do]");
  const el = rowOf(target);
  if (button) {
    const what = button.dataset.do;
    if (what === "open-conversation") return vscode.postMessage({ type: "openConversation" });
    return;
  }
  if (!el) return;
  el.focus();
  activate(el);
});

// Up and Down move between rows.
lists.addEventListener("keydown", (e) => {
  const el = rowOf(e.target);
  if (e.key === "Escape") return hover.close();
  if (!el) return;
  const go = termKey(e, el);
  if (go) return vscode.postMessage(go);
  const rows = Array.from(lists.querySelectorAll<HTMLElement>(".row")).filter((r) => r.offsetParent !== null);
  const at = rows.indexOf(el);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  } else if (e.key === "Enter") {
    e.preventDefault();
    activate(el);
  }
});
// The first row is where Tab lands.
lists.addEventListener("focusin", () => {
  for (const r of Array.from(lists.querySelectorAll<HTMLElement>(".row"))) r.tabIndex = r === document.activeElement ? 0 : -1;
});

window.addEventListener("message", (event: MessageEvent<ToSidebar | CodeNamesMessage>) => {
  if (event.data.type === "codeNames") return hover.codeNamesCame(event.data.id, event.data.names);
  applyTermColours(event.data.termColors);
  state = event.data;
  tickets = new Map(state.tickets.map((t) => [t.key, t]));
  decisionFiles = new Map(state.decisionFiles.map((i) => [i.key, i]));
  render();
  const first = lists.querySelector<HTMLElement>(".row");
  if (first && !lists.querySelector('.row[tabindex="0"]')) first.tabIndex = 0;
});

vscode.postMessage({ type: "ready" });
