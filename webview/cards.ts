// What hover cards say about terms, retired words, near matches, decisions, side discussions and
// document references, shared by the conversation panel, the sidebar and the
// outline. Tickets have their own, in ticketCard.ts.

import { DECISIONS_DIR, decisionKey, isDecisionKey } from "../src/core/documents.ts";
import { settleChoices } from "../src/core/lists.ts";
import { moreText, nameKind, shownCodeNames, type CodeName } from "../src/core/codeNames.ts";
import { canRetire, type NearHit, nearMessage, retireTitle, wordToRetire } from "../src/core/nearMatch.ts";
import { OPEN_STATUS, otherWords, otherWordsLabel, placesText } from "../src/core/termMatch.ts";
import type { TermColors } from "../src/core/theme.ts";
import type { Decision, DocItem, FromWebview, SideInfo, TermEntry } from "../src/core/types.ts";
import { escapeHtml, refNav } from "./ticketCard.ts";
import { noOriginLine, originButton } from "./origin.ts";
import { NO_ORIGIN } from "../src/core/origin.ts";

export { escapeHtml };

/** Card text: [[T1]] reads as T1, since a card cannot nest cards. */
export const plain = (text: string) => escapeHtml(text.replace(/\[\[([^\[\]\n]+)\]\]/g, "$1"));

/** A message as one line of plain text, cut to length. */
export function excerpt(text: string, length: number): string {
  const line = text
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/\[\[([^\[\]\n]+)\]\]/g, "$1")
    .replace(/`|\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > length ? line.slice(0, length - 1) + "…" : line;
}

/**
 * An open term: the name to settle on, filled with the recommendation and editable;
 * the other words fill it with a click; Settle (or Enter) runs `/terms N <name>`.
 */
function settleControls(t: TermEntry): string {
  const words = settleChoices(t).filter((w) => w.toLowerCase() !== t.rec.toLowerCase());
  return (
    `<div class="card-actions settle">` +
    `<input type="text" class="term-name" data-id="${t.id}" value="${escapeHtml(t.rec)}" aria-label="The term" placeholder="The term for this idea">` +
    `<button type="button" data-action="settle-term" data-id="${t.id}">Settle</button></div>` +
    (words.length
      ? `<p class="muted">${otherWordsLabel(t)}: ${words.map((w) => `<button type="button" class="word" data-action="use-word" data-word="${escapeHtml(w)}">${escapeHtml(w)}</button>`).join(" ")}</p>`
      : "")
  );
}

/**
 * The code names that hold the entry's words (P93), as the editor's hover lists
 * them: the first few, each in its word's colour, a click opening its declaration;
 * then how many more Find references lists.
 */
function codeNamesLine(t: TermEntry, names: CodeName[] | undefined): string {
  const { shown, more } = shownCodeNames(names);
  if (!shown.length) return "";
  const link = (n: CodeName) =>
    `<button type="button" class="code-name ${nameKind(t, n)}" data-action="open-file" data-path="${escapeHtml(n.path)}" data-line="${n.line + 1}" ` +
    `title="${escapeHtml(`${n.kind} in ${n.path}:${n.line + 1}`)}">${escapeHtml(n.name)}</button>`;
  return `<p class="muted">Code names: ${shown.map(link).join(", ")}${more ? ` ${moreText(more)}` : ""}</p>`;
}

/** The card's lines after the idea, as the editor's hover has them: the other words, how far they reach, then its code names. */
function termTail(t: TermEntry, withWords: boolean, names: CodeName[] | undefined): string {
  const others = otherWords(t);
  const places = placesText(t.spread);
  return (
    (withWords && others.length ? `<p class="muted">${otherWordsLabel(t)}: ${others.map((w) => `<code>${escapeHtml(w)}</code>`).join(", ")}</p>` : "") +
    (places ? `<p class="muted">${escapeHtml(places)}</p>` : "") +
    codeNamesLine(t, names)
  );
}

/** A term's card, worded as the editor's hover: an open entry's adds the box to settle it, which lists its other words. */
export function termCard(t: TermEntry, names?: CodeName[]): string {
  const open = t.status === "open";
  return (
    `<div class="card-head"><span class="card-key">T${t.id}</span><span class="badge term-${t.status}">${open ? OPEN_STATUS : t.status}</span></div>` +
    (open ? "" : `<div class="card-title">${escapeHtml(t.term)}</div>`) +
    `<p>${plain(t.idea)}</p>` +
    (open ? settleControls(t) + termTail(t, false, names) : termTail(t, true, names)) +
    termNav(t, true)
  );
}

/**
 * A side discussion. Over its passage the quote is left out, since it would say
 * nothing. click says what clicking the reference or row does; the button does the
 * other thing: Go to scrolls to the passage, Open opens the side discussion.
 */
export function sideCard(s: SideInfo, o: { onPassage?: boolean; click: string; button?: "goto" | "open" }): string {
  const button =
    o.button === "goto"
      ? `<button type="button" class="secondary" data-action="goto-side" data-id="${s.id}">Go to</button>`
      : o.button === "open"
        ? `<button type="button" class="secondary" data-action="open-side" data-id="${s.id}">Open</button>`
        : "";
  return (
    `<div class="card-head"><span class="card-key">S${s.id}</span><span class="badge ${s.status === "merged" ? "decided" : "open"}">${s.status}</span><span class="badge">${s.mode}</span></div>` +
    `<p>${o.onPassage ? "A side discussion about this passage." : `«${escapeHtml(excerpt(s.quote, 200))}»`}</p>` +
    `<p class="muted">${s.messages} messages. ${escapeHtml(o.click)}</p>` +
    (button ? `<div class="card-actions">${button}</div>` : "")
  );
}

/**
 * A near match in the user's message: what it looks like, and, for an inflection
 * of a retired word, Retire it too, which runs `/terms alias N -w WORD`. A sent
 * message cannot be edited, so there is no Replace.
 */
export function hintCard(hit: Pick<NearHit, "entry" | "matched" | "word" | "kind">): string {
  const t = hit.entry;
  const button = canRetire(hit)
    ? `<div class="card-actions"><button type="button" data-action="retire-too" data-id="${t.id}" data-word="${escapeHtml(wordToRetire(hit.matched))}">${escapeHtml(retireTitle(hit))}</button></div>`
    : "";
  return (
    `<div class="card-head"><span class="card-key">T${t.id}</span><span class="badge hint">${hit.kind === "typo" ? "typo?" : "near match"}</span></div>` +
    `<p>${escapeHtml(nearMessage(hit))}</p>` +
    `<p class="muted">${plain(t.idea)}</p>` +
    button +
    termNav(t)
  );
}

/** A retired word's card, worded as the editor's hover. */
export function retiredCard(t: TermEntry, word: string, names?: CodeName[]): string {
  return (
    `<div class="card-head"><span class="badge retired">retired word</span></div>` +
    `<p><code>${escapeHtml(word.replace(/\s+/g, " "))}</code> is retired: use <strong>${escapeHtml(t.term)}</strong> · T${t.id}</p>` +
    `<p>${plain(t.idea)}</p>` +
    termTail(t, true, names) +
    termNav(t)
  );
}

/**
 * An open decision: Agree (records the recommendation) and a box for another answer.
 * A decided one: Promote to ADR, which runs `/dec promote N` (P33), and Change answer, which
 * puts the box, filled with the answer, in place of the answer's line. A promoted one
 * has neither: its ADR is not edited, a new decision replaces it.
 */
function answerControls(d: Decision): string {
  // P41: the message it was settled in, on a decided or promoted one.
  const origin = originButton(d.origin);
  if (d.status === "promoted") return noOriginLine(d.origin, NO_ORIGIN.decision) + (origin ? `<div class="card-actions">${origin}</div>` : "");
  const open = d.status === "open";
  const box =
    `<textarea class="answer" rows="2" data-id="${d.id}"${open ? "" : " hidden"} ` +
    `placeholder="${open && d.rec ? "Or your own answer" : "Your answer"}. Enter records it, Shift+Enter adds a line.">` +
    `${open ? "" : escapeHtml(d.answer)}</textarea>`;
  const buttons = open
    ? d.rec ? `<button type="button" data-action="agree" data-id="${d.id}">Agree</button>` : ""
    : `<button type="button" data-action="promote" data-id="${d.id}">Promote to ADR</button>` +
      `<button type="button" class="secondary" data-action="change">Change answer</button>` +
      origin;
  return (open ? "" : noOriginLine(d.origin, NO_ORIGIN.decision)) + (buttons ? `<div class="card-actions">${buttons}</div>` : "") + box;
}

/**
 * A promoted decision's ADR, always a link: to its file and with its title when `get`
 * finds it, else by its id, which the extension resolves to the file in docs/decisions/.
 */
function promotedTo(adr: string, get: (key: string) => DocItem | undefined): string {
  const item = get(decisionKey(adr));
  const path = item ? item.path : `${DECISIONS_DIR}${adr}`;
  const line = item ? ` data-line="${item.line}"` : "";
  const link = `<button type="button" class="file-link" data-action="open-file" data-path="${escapeHtml(path)}"${line}>ADR ${escapeHtml(adr)}</button>`;
  return `<p><span class="muted">Promoted to</span> ${link}${item ? `: ${docText(item.text)}` : ""}</p>`;
}

/** A ledger decision; `get` finds a promoted one's ADR. */
export function decisionCard(d: Decision, get: (key: string) => DocItem | undefined = () => undefined): string {
  return (
    `<div class="card-head"><span class="card-key">D${d.id}</span><span class="badge ${d.status}">${d.status}</span></div>` +
    `<div class="card-title">${plain(d.text)}</div>` +
    (d.rec ? `<p><span class="muted">Recommended:</span> ${plain(d.rec)}</p>` : "") +
    (d.answer ? `<p class="agreed"><span class="muted">Agreed:</span> ${plain(d.answer)}</p>` : "") +
    (d.status === "promoted" && d.adr ? promotedTo(d.adr, get) : "") +
    answerControls(d)
  );
}

/** A document's text for a card: `code` as code, the rest plain. */
const docText = (text: string) => escapeHtml(text.replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")).replace(/`([^`\n]+)`/g, "<code>$1</code>");

/** A place in a file, as a link that opens it there. */
const fileLink = (at: { file: string; path: string; line: number }) =>
  `<button type="button" class="file-link" data-action="open-file" data-path="${escapeHtml(at.path)}" data-line="${at.line}">${escapeHtml(at.file)}:${at.line}</button>`;

const doneBadge = (done: boolean) => `<span class="badge ${done ? "decided" : "open"}">${done ? "done" : "to do"}</span>`;

/**
 * What an item needs: each by its key, text and whether it is done, a click opening
 * it; then, for an open item, whether it is ready or what it still waits for.
 */
function needsList(item: DocItem, get: (key: string) => DocItem | undefined): string {
  if (!item.needs?.length) return "";
  const found = item.needs.map((key) => ({ key, need: get(key) }));
  const rows = found.map(({ key, need }) =>
    need
      ? `<li><button type="button" class="file-link" data-action="open-file" data-path="${escapeHtml(need.path)}" data-line="${need.line}">${escapeHtml(key)}</button> ` +
        `${docText(need.text)}${need.done === undefined ? "" : ` ${doneBadge(need.done)}`}</li>`
      : `<li>${escapeHtml(key)} <span class="badge missing">not found</span></li>`,
  );
  let state = "";
  if (item.done === false) {
    const waiting = found.filter(({ need }) => !need?.done).map(({ key }) => escapeHtml(key));
    state = waiting.length ? `<p class="muted">Waits for ${waiting.join(", ")}.</p>` : `<p><strong>Ready</strong>: everything it needs is done.</p>`;
  }
  return `<p class="muted">Needs:</p><ul class="card-links">${rows.join("")}</ul>${state}`;
}

/**
 * A document reference: the item's text, whether a checklist item is done, what it
 * needs, and where it is; for a heading, the start of its section. `get` finds the
 * items it needs.
 */
export function documentCard(item: DocItem, get: (key: string) => DocItem | undefined = () => undefined): string {
  if (item.decision) return decisionRecordCard(item, get);
  const heading = item.key.includes("#");
  const state = item.done === undefined ? "" : doneBadge(item.done);
  const where = heading ? "" : item.context ? `<p class="muted">Under ${docText(item.context)}</p>` : "";
  return (
    `<div class="card-head"><span class="card-key">${escapeHtml(heading ? item.file : item.key)}</span>${state}` +
    `${heading ? `<span class="badge">section</span>` : `<span class="badge">${escapeHtml(item.file)}</span>`}</div>` +
    `<div class="card-title">${docText(item.text)}</div>` +
    (heading && item.context ? `<p class="muted">${docText(item.context)}</p>` : where) +
    needsList(item, get) +
    (item.also?.length ? `<p class="muted">Also defined in ${item.also.map(fileLink).join(", ")}.</p>` : "") +
    `<div class="card-actions">${refNav("document", item.key)}</div>` +
    `<p class="muted">Click to open ${escapeHtml(item.file)}:${item.line}.</p>`
  );
}

/**
 * A lasting decision (P32): its id, status and topic, title, when it was decided,
 * its opening paragraph, and the decision that replaced it, a click opening that one.
 */
function decisionRecordCard(item: DocItem, get: (key: string) => DocItem | undefined): string {
  const d = item.decision!;
  const status = d.replaced ? "replaced" : d.status;
  const statusClass = d.replaced ? "open" : d.status.toLowerCase() === "active" ? "decided" : "";
  const by = d.replacedBy ? get(decisionKey(d.replacedBy)) : undefined;
  const replaced = !d.replaced
    ? ""
    : by
      ? `<p>Replaced by <button type="button" class="file-link" data-action="open-file" data-path="${escapeHtml(by.path)}" data-line="${by.line}">ADR ${escapeHtml(d.replacedBy!)}</button> ${docText(by.text)}</p>`
      : d.replacedBy
        ? `<p>Replaced by ADR ${escapeHtml(d.replacedBy)} <span class="badge missing">not found</span></p>`
        : `<p class="muted">${escapeHtml(d.status)}</p>`;
  return (
    `<div class="card-head"><span class="card-key">ADR ${escapeHtml(d.id)}</span>` +
    `<span class="badge${statusClass ? ` ${statusClass}` : ""}">${escapeHtml(status)}</span>` +
    `${d.topic ? `<span class="badge">${escapeHtml(d.topic)}</span>` : ""}</div>` +
    `<div class="card-title">${docText(item.text)}</div>` +
    (d.date ? `<p class="muted">Decided ${escapeHtml(d.date)}.</p>` : "") +
    (item.context ? `<p>${docText(item.context)}</p>` : "") +
    replaced +
    (item.also?.length ? `<p class="muted">The same id is in ${item.also.map(fileLink).join(", ")}: one needs a new id.</p>` : "") +
    noOriginLine(d.origin, NO_ORIGIN.decision) +
    `<div class="card-actions">${refNav("document", item.key)}${originButton(d.origin)}</div>` +
    `<p class="muted">Click to open ${escapeHtml(item.file)}.</p>`
  );
}

/** A document reference to an item no file defines: where it was looked for. */
export function missingDocumentCard(key: string, files: string[]): string {
  if (isDecisionKey(key)) return `<p>No decision <strong>ADR ${escapeHtml(key.slice(4))}</strong> in ${escapeHtml(DECISIONS_DIR)}.</p>`;
  const hash = key.indexOf("#");
  const what = hash >= 0 ? `No heading <strong>#${escapeHtml(key.slice(hash + 1))}</strong>` : `No item <strong>${escapeHtml(key)}</strong>`;
  return `<p>${what} in ${files.length ? files.map(escapeHtml).join(" or ") : "the project's Markdown files"}.</p>`;
}

/** Colours term words as the editor does, from its settings; one not given keeps the stylesheet's default. */
export function applyTermColours(colours: TermColors): void {
  for (const name of ["term", "retired", "open"] as const) {
    const colour = colours[name];
    if (colour) document.body.style.setProperty(`--term-${name}`, colour);
    else document.body.style.removeProperty(`--term-${name}`);
  }
}

/** Go to definition and Find references for a term (P84), the same answers F12 and Shift+F12 give in a document; on the term's own card, Rename… (P28); Go to origin (P41). */
function termNav(t: TermEntry, renames = false): string {
  return (
    noOriginLine(t.origin, NO_ORIGIN.term) +
    `<div class="card-actions">` +
    `<button type="button" class="secondary" data-action="term-definition" data-id="${t.id}" title="F12 on a focused term">Go to definition</button>` +
    `<button type="button" class="secondary" data-action="term-references" data-id="${t.id}" title="Shift+F12 on a focused term">Find references</button>` +
    // P28: a settled term is renamed from its card, as F2 on one of its places in a file does.
    (renames && t.status === "settled" ? `<button type="button" class="secondary" data-action="rename-term" data-id="${t.id}" title="F2 on the term in a file">Rename…</button>` : "") +
    originButton(t.origin) +
    `</div>`
  );
}

/**
 * F12 or Shift+F12 on a focused term, retired word or near match, as on its
 * words in a document (P84), and on an ADR, a document item or a ticket (P40): the
 * message that opens its definition or its references, with the key's default
 * stopped; otherwise nothing.
 */
export function termKey(e: KeyboardEvent, el: HTMLElement | undefined): FromWebview | undefined {
  if (e.key !== "F12") return undefined;
  const { kind = "", key = "" } = el?.dataset ?? {};
  const m = /^T(\d+)$/.exec(key);
  let go: FromWebview | undefined;
  if (m && ["term", "retired", "hint"].includes(kind)) go = { type: "showTerm", id: Number(m[1]), references: e.shiftKey };
  // ADR 20261221-084954: an ADR (a document reference, or the sidebar's ADR row), a document item or a ticket, the same way (P40).
  else if (key && (kind === "document" || kind === "adr")) go = { type: "showRef", kind: "document", key, references: e.shiftKey };
  else if (key && kind === "ticket") go = { type: "showRef", kind: "ticket", key, references: e.shiftKey };
  if (go) e.preventDefault();
  return go;
}
