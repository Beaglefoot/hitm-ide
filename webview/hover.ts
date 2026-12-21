// Hover cards: shown as soon as the pointer reaches a reference, kept while the
// pointer is over the card, pinned while the user types in it. The buttons cards
// share (answer a decision, fetch a ticket, show its graph, open it or a file) are handled
// here, so every page that shows cards behaves the same.

import { answerCommand } from "../src/core/answer.ts";
import type { CodeName } from "../src/core/codeNames.ts";
import type { Decision, FromWebview } from "../src/core/types.ts";
import { originOf } from "./origin.ts";

/**
 * How long the pointer rests on a reference before its card shows: longer than VS
 * Code's own hovers (editor.hover.delay, 300 ms by default), so moving across text or
 * a list does not flash cards. The keyboard shows them at once.
 */
export const HOVER_DELAY = 500;
/** The same for the sidebar's and the outline's rows, which the pointer crosses more often on its way. */
export const LIST_HOVER_DELAY = 750;

export interface HoverPage {
  card: HTMLElement;
  /** What shows a card under the pointer, if anything. */
  target(node: EventTarget | null): HTMLElement | undefined;
  /** The card's HTML for an element; empty shows none. */
  content(el: HTMLElement): string;
  decision(id: number): Decision | undefined;
  post(message: FromWebview): void;
  /** Buttons only this page has, such as Stop in the activity spinner's card. */
  action?(action: string, button: HTMLElement): void;
}

/** The term a card is about, on a term word, a retired word or a term's row: its number. */
function termOf(el: HTMLElement): number | undefined {
  const { kind, key = "" } = el.dataset;
  const m = /^T(\d+)$/.exec(key);
  return m && (kind === "term" || kind === "retired") ? Number(m[1]) : undefined;
}

export class Hover {
  /** The element the card is showing, so it can be placed again when it grows. */
  shown?: HTMLElement;
  /**
   * Each term's code names (P93), by its number, as the extension last sent them.
   * A term's card asks for them each time it shows, since a file may have changed
   * them, and is drawn again when they come.
   */
  readonly codeNames = new Map<number, CodeName[]>();
  pinned?: HTMLElement;
  private timer?: ReturnType<typeof setTimeout>;
  /** A card waiting to show, for an area that shows cards after a pause. */
  private pending?: ReturnType<typeof setTimeout>;
  private readonly page: HoverPage;

  constructor(page: HoverPage) {
    this.page = page;
    const card = page.card;
    // The pointer over the card keeps it open, so its buttons can be reached.
    card.addEventListener("mouseenter", () => clearTimeout(this.timer));
    card.addEventListener("mouseleave", (e) => {
      if (!page.target(e.relatedTarget)) this.hideSoon();
    });
    // Typing in the card pins it, so it stays until the answer is sent or dismissed.
    card.addEventListener("focusin", () => {
      if (this.shown) this.pinned = this.shown;
    });
    card.addEventListener("click", (e) => this.click(e));
    // A click anywhere else closes a pinned card; a click on something with a card is
    // the page's to handle, since it may pin that one instead.
    document.addEventListener("click", (e) => {
      if (this.pinned && !card.contains(e.target as Node) && !page.target(e.target)) this.close();
    });
    // So does leaving the page, unless something is typed and not yet sent.
    window.addEventListener("blur", () => {
      const typed = Array.from(card.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("textarea.answer, input.term-name")).some(
        (box) => box.value !== box.defaultValue,
      );
      if (this.pinned && !typed) this.close();
    });
    card.addEventListener("keydown", (e) => {
      const box = (e.target as HTMLElement).closest?.<HTMLTextAreaElement>("textarea.answer");
      const name = (e.target as HTMLElement).closest?.<HTMLInputElement>("input.term-name");
      if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if (box && e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        this.answer(Number(box.dataset.id), box.value);
      } else if (name && e.key === "Enter" && !e.isComposing) {
        e.preventDefault();
        this.settle(Number(name.dataset.id), name.value);
      }
    });
  }

  /**
   * Shows cards for what the pointer reaches in an area; with focus, also for what
   * the keyboard reaches. With delay, the pointer has to rest that long on a target
   * first, so sliding across a list shows nothing; the keyboard shows cards at once.
   */
  watch(area: HTMLElement, { focus = false, delay = 0 }: { focus?: boolean; delay?: number } = {}): void {
    area.addEventListener("mouseover", (e) => {
      const el = this.page.target(e.target);
      if (!el || this.pinned || el === this.shown && !this.page.card.hidden) return;
      clearTimeout(this.pending);
      if (delay) this.pending = setTimeout(() => !this.pinned && this.show(el), delay);
      else this.show(el);
    });
    area.addEventListener("mouseout", (e) => {
      const from = this.page.target(e.target);
      if (from && this.page.target(e.relatedTarget) !== from) clearTimeout(this.pending);
      if (from && !this.page.target(e.relatedTarget)) this.hideSoon();
    });
    if (!focus) return;
    area.addEventListener("focusin", (e) => {
      const el = this.page.target(e.target);
      if (el) this.show(el);
    });
    area.addEventListener("focusout", (e) => {
      if (!this.page.card.contains(e.relatedTarget as Node | null)) this.hide();
    });
  }

  show(el: HTMLElement): void {
    clearTimeout(this.timer);
    const html = this.page.content(el);
    if (!html) return;
    this.shown = el;
    this.page.card.innerHTML = html;
    this.page.card.hidden = false;
    this.place(el);
    const id = termOf(el);
    if (id !== undefined) this.page.post({ type: "codeNames", id });
  }

  /** The code names of term T<ID> came: its card shows them, if it is showing. */
  codeNamesCame(id: number, names: CodeName[]): void {
    const had = JSON.stringify(this.codeNames.get(id) ?? []);
    this.codeNames.set(id, names);
    if (this.shown && termOf(this.shown) === id && had !== JSON.stringify(names)) this.refresh();
  }

  /** Shows the card again with fresh content, unless the user is typing in it. */
  refresh(): void {
    const card = this.page.card;
    if (!this.shown || card.hidden || card.contains(document.activeElement)) return;
    if (!this.shown.isConnected) return this.close();
    const html = this.page.content(this.shown);
    if (!html) return this.close();
    card.innerHTML = html;
    this.place(this.shown);
  }

  place(el: HTMLElement): void {
    const card = this.page.card;
    const r = el.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 16);
    card.style.width = `${width}px`;
    card.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - width - 8))}px`;
    const below = r.bottom + 6;
    const height = card.offsetHeight;
    card.style.top = `${below + height < window.innerHeight ? below : Math.max(8, r.top - height - 6)}px`;
  }

  hide(): void {
    clearTimeout(this.timer);
    if (!this.pinned) this.page.card.hidden = true;
  }

  close(): void {
    this.pinned = undefined;
    this.hide();
  }

  /**
   * Closes the card when the page scrolls, since it would stay put while its row moves
   * away; a card waiting to show is dropped too. Scrolling inside the card, or a card
   * being typed in, keeps it.
   */
  closeOnScroll(): void {
    const card = this.page.card;
    // Capture, since scroll does not bubble: any scrolling list on the page counts.
    window.addEventListener(
      "scroll",
      (e) => {
        if (card.contains(e.target as Node) || card.contains(document.activeElement)) return;
        clearTimeout(this.pending);
        if (!card.hidden || this.pinned) this.close();
      },
      true,
    );
  }

  /** Hides the card after a moment, so the pointer can cross the gap from a reference to it. */
  hideSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), 250);
  }

  /** Pins the card on an element, or unpins it when it is already pinned there. */
  togglePin(el: HTMLElement): void {
    this.pinned = this.pinned === el ? undefined : el;
    if (this.pinned) this.show(el);
    else this.hide();
  }

  /** Records an answer the way `/dec N …` typed in the composer would. */
  private answer(id: number, text: string): void {
    const line = answerCommand(id, text);
    if (!line) return;
    this.page.post({ type: "send", text: line });
    this.close();
  }

  /** Settles a term the way `/terms N <term>` typed in the composer would. */
  private settle(id: number, name: string): void {
    const term = name.replace(/\s+/g, " ").trim();
    if (!term) return;
    this.page.post({ type: "send", text: `/terms ${id} ${term}` });
    this.close();
  }

  private click(e: MouseEvent): void {
    const button = (e.target as HTMLElement).closest?.<HTMLElement>("button[data-action]");
    if (!button) return;
    const action = button.dataset.action ?? "";
    const key = button.dataset.key ?? "";
    if (action === "fetch-ticket") {
      button.setAttribute("disabled", "");
      this.page.post({ type: "fetchTicket", key });
    } else if (action === "list-children") {
      button.setAttribute("disabled", "");
      this.page.post({ type: "listChildren", key });
    } else if (action === "ticket-graph") {
      this.close();
      this.page.post({ type: "ticketGraph", key });
    } else if (action === "open-file") {
      this.close();
      this.page.post({ type: "openFile", path: button.dataset.path ?? "", line: Number(button.dataset.line) || undefined });
    } else if (action === "open-side") {
      this.close();
      this.page.post({ type: "openSide", id: Number(button.dataset.id) });
    } else if (action === "open-ticket") {
      this.page.post({ type: "openUrl", url: button.dataset.url ?? "" });
    } else if (action === "go-to-origin") {
      this.close();
      this.page.post({ type: "goToOrigin", origin: originOf(button) });
    } else if (action === "promote") {
      // As `/dec promote N` typed in the composer would: Claude writes the ADR.
      this.page.post({ type: "send", text: `/dec promote ${button.dataset.id}` });
      this.close();
    } else if (action === "agree") {
      const d = this.page.decision(Number(button.dataset.id));
      if (d?.rec) this.answer(d.id, d.rec);
    } else if (action === "settle-term") {
      const name = this.page.card.querySelector<HTMLInputElement>("input.term-name");
      if (name) this.settle(Number(button.dataset.id), name.value);
    } else if (action === "term-definition" || action === "term-references") {
      this.close();
      this.page.post({ type: "showTerm", id: Number(button.dataset.id), references: action === "term-references" });
    } else if (action === "ref-definition" || action === "ref-references") {
      this.close();
      const kind = button.dataset.kind === "ticket" ? "ticket" : "document";
      this.page.post({ type: "showRef", kind, key: button.dataset.key ?? "", references: action === "ref-references" });
    } else if (action === "rename-term") {
      this.close();
      this.page.post({ type: "renameTerm", id: Number(button.dataset.id) });
    } else if (action === "retire-too") {
      // As `/terms alias N -w WORD` typed in the composer would; the word needs no quotes.
      this.page.post({ type: "send", text: `/terms alias ${button.dataset.id} -w ${button.dataset.word ?? ""}` });
      this.close();
    } else if (action === "use-word") {
      const name = this.page.card.querySelector<HTMLInputElement>("input.term-name");
      if (!name) return;
      name.value = button.dataset.word ?? "";
      name.focus();
    } else if (action === "change") {
      const box = this.page.card.querySelector<HTMLTextAreaElement>("textarea.answer");
      if (!box) return;
      button.hidden = true;
      box.hidden = false;
      // The box holds the answer now: its line would say it twice.
      const agreed = this.page.card.querySelector<HTMLElement>("p.agreed");
      if (agreed) agreed.hidden = true;
      if (this.shown) this.place(this.shown);
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    } else this.page.action?.(action, button);
  }
}
