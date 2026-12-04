// The window's ticket records: read from and written to the project's .claude/tickets/,
// with citations from the conversation and fetches from the tracker. The panels, the
// sidebar and the graph read them here and hear when they change.

import * as vscode from "vscode";
import { readEpicChildren, readIssue, readIssueContext } from "./core/issueFetch.ts";
import { isIssueKey, shortKey, type IssueContext } from "./core/issues.ts";
import { isListedPrefix } from "./core/markup.ts";
import { formatTokens } from "./core/side.ts";
import { fetchTicket, listChildren, readToolResult, writeGist, type FetchResult } from "./core/ticketFetch.ts";
import {
  addCitation,
  applyChildren,
  applyFacts,
  canListChildren,
  emptyRecord,
  ticketCard,
  ticketLink,
  type Citation,
  type TicketRecord,
} from "./core/tickets.ts";
import { readRecords, watchRecords, writeRecord } from "./core/ticketStore.ts";
import type { MarkupSettings, TicketCard } from "./core/types.ts";

/** What a fetch read last time, measured; used for the cost hint until one runs here. */
const FIRST_GUESS = 41_000;
const TOKENS_KEY = "hitm.ticketFetchTokens";
/** What a GitHub or GitLab issue's gist costs, until one is written here; the read itself is free. */
const FIRST_GIST_GUESS = 1_500;
const GIST_TOKENS_KEY = "hitm.issueGistTokens";
/** What listing a tracker epic's children read, until one runs here: a fetch, plus the search's rows. */
const FIRST_CHILDREN_GUESS = 45_000;
const CHILDREN_TOKENS_KEY = "hitm.ticketChildrenTokens";
/** Fetches at once; the rest wait. */
const AT_ONCE = 2;

const contexts = new Map<string, IssueContext>();

/**
 * The GitHub or GitLab repository a folder's origin points at, and the hosts that
 * can be read; asked of git and glab once per folder.
 */
export function issueContextOf(cwd: string): IssueContext {
  let ctx = contexts.get(cwd);
  if (!ctx) contexts.set(cwd, (ctx = readIssueContext(cwd)));
  return ctx;
}

type Log = (line: string) => void;

export class Tickets {
  private dir?: string;
  private cwd = "";
  private records = new Map<string, TicketRecord>();
  private readonly fetching = new Set<string>();
  /** Epics whose children are being listed. */
  private readonly listing = new Set<string>();
  /** Keys whose automatic fetch failed in this window; Fetch still tries them. */
  private readonly failed = new Set<string>();
  /** Bare #12s the host said do not exist: not issues, so never recorded. */
  private readonly notIssues = new Set<string>();
  private readonly waiting: Array<() => void> = [];
  private running = 0;
  private stopWatching?: () => void;
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private context?: vscode.ExtensionContext;
  private log: Log = () => {};

  init(context: vscode.ExtensionContext, log: Log): void {
    this.context = context;
    this.log = log;
  }

  /** Points at a project's ticket folder; nothing changes when it is the same one. */
  open(dir: string, cwd: string): void {
    this.cwd = cwd;
    if (dir === this.dir) return;
    this.stopWatching?.();
    this.dir = dir;
    this.records = readRecords(dir);
    this.stopWatching = watchRecords(dir, () => {
      if (this.dir !== dir) return;
      this.records = readRecords(dir);
      this.emitter.fire();
    });
    this.log(`read ${this.records.size} ticket records from ${dir}`);
    this.emitter.fire();
  }

  /** Whether a project's ticket folder is open: the panel opens it, or a button on an editor's hover card. */
  get isOpen(): boolean {
    return !!this.dir;
  }

  isListing(key: string): boolean {
    return this.listing.has(key);
  }

  /** What a ticket's Fetch and, for an epic, List children cost, as its card in the panel says. */
  costs(key: string, type: string | undefined): { fetchCost: string; listCost?: string } {
    return { fetchCost: isIssueKey(key) ? this.gistCost() : this.fetchCost(), ...(canListChildren(key, type) ? { listCost: this.childrenCost(key) } : {}) };
  }

  get(key: string): TicketRecord | undefined {
    return this.records.get(key);
  }

  all(): Map<string, TicketRecord> {
    return this.records;
  }

  isFetching(key: string): boolean {
    return this.fetching.has(key);
  }

  cards(): TicketCard[] {
    const ctx = this.cwd ? issueContextOf(this.cwd) : undefined;
    return [...this.records.values()].map((r) => {
      const plain = ticketCard(r, this.fetching.has(r.key), this.listing.has(r.key));
      const card = canListChildren(r.key, r.type?.value) ? { ...plain, listCost: this.childrenCost(r.key) } : plain;
      if (!isIssueKey(r.key) && !r.links.some((l) => isIssueKey(l.key)) && !r.children?.some(isIssueKey)) return card;
      return {
        ...card,
        label: shortKey(r.key, ctx),
        links: card.links.map((l) => ({ ...l, label: shortKey(l.key, ctx) })),
        ...(card.children ? { children: card.children.map((c) => ({ ...c, label: shortKey(c.key, ctx) })) } : {}),
        ...(isIssueKey(r.key) ? { fetchCost: this.gistCost() } : {}),
      };
    });
  }

  /** What one fetch costs, worded for a button: the last fetch's size. */
  fetchCost(): string {
    const n = this.context?.globalState.get<number>(TOKENS_KEY) ?? FIRST_GUESS;
    return `${formatTokens(n)} tokens, mostly cached`;
  }

  /** What a GitHub or GitLab fetch costs: only its gist uses tokens. */
  private gistCost(): string {
    const n = this.context?.globalState.get<number>(GIST_TOKENS_KEY) ?? FIRST_GIST_GUESS;
    return `${formatTokens(n)} tokens for the gist`;
  }

  /** What List children costs: nothing on GitLab, else the last listing's size. */
  private childrenCost(key: string): string {
    if (isIssueKey(key)) return "no tokens";
    const n = this.context?.globalState.get<number>(CHILDREN_TOKENS_KEY) ?? FIRST_CHILDREN_GUESS;
    return `${formatTokens(n)} tokens, mostly cached`;
  }

  /**
   * Lists an epic's children now, from List children in its card: through glab for a
   * GitLab epic, else a search in the tracker. The epic's links are left alone.
   */
  async listChildren(key: string): Promise<void> {
    if (!this.dir || this.listing.has(key)) return;
    const dir = this.dir;
    const cwd = this.cwd;
    this.listing.add(key);
    this.emitter.fire();
    try {
      await this.slot();
      let facts;
      try {
        if (isIssueKey(key)) facts = await readEpicChildren(key, issueContextOf(cwd), cwd);
        else {
          const result = await listChildren(key, this.options(key));
          void this.context?.globalState.update(CHILDREN_TOKENS_KEY, result.tokens);
          this.log(`listed the children of ${key}: ${result.tokens} tokens`);
          if (!result.found) throw new Error("the tracker has no such epic");
          facts = result.facts;
        }
      } finally {
        this.release();
      }
      if (this.dir !== dir) return;
      this.save(applyChildren(this.records, key, facts, new Date().toISOString()));
      this.log(`${key} has ${facts.children.length} children listed${facts.total ? ` of ${facts.total}` : ""}`);
    } catch (err) {
      this.log(`could not list the children of ${key}: ${(err as Error).message}`);
      void vscode.window.showErrorMessage(`Could not list the children of ${key}: ${(err as Error).message}`);
    } finally {
      this.listing.delete(key);
      this.emitter.fire();
    }
  }

  /**
   * Records that a message cites a key. A key never fetched is fetched in the
   * background when its prefix is listed in hitm.ticketPrefixes and `fetch` allows it.
   */
  cite(key: string, citation: Citation, settings: MarkupSettings, fetch: boolean): void {
    if (!this.dir) return;
    const r = this.addCitation(key, citation);
    if (fetch && !r.fetched && !this.failed.has(key) && (isIssueKey(key) || isListedPrefix(key, settings))) void this.fetch(key, false);
  }

  /** True when a record says the issue exists: fetched and found, or learned from a neighbour. */
  confirmed(key: string): boolean {
    const r = this.records.get(key);
    return Boolean(r && !r.missing && (r.fetched || r.title));
  }

  /**
   * A bare #12: cited only once the host says the issue exists, since it may be a
   * step or a colour. Until then nothing is recorded; when `fetch` is false
   * (history read back) an unknown one is left alone.
   */
  citeBare(key: string, citation: Citation, fetch: boolean): void {
    if (!this.dir || this.notIssues.has(key)) return;
    if (this.confirmed(key)) {
      const r = this.addCitation(key, citation);
      if (fetch && !r.fetched && !this.failed.has(key)) void this.fetchIssue(key, false);
      return;
    }
    if (!fetch || this.fetching.has(key) || this.failed.has(key)) return;
    void this.fetchIssue(key, false, (found) => {
      if (found) this.addCitation(key, citation);
      else this.notIssues.add(key);
    });
  }

  private addCitation(key: string, citation: Citation): TicketRecord {
    const r = this.records.get(key) ?? emptyRecord(key);
    this.records.set(key, r);
    if (addCitation(r, citation)) this.save([key]);
    return r;
  }

  /** Fetches a ticket now, from Fetch in a card, the sidebar or the graph. */
  async fetch(key: string, byHand = true): Promise<void> {
    if (isIssueKey(key)) return this.fetchIssue(key, byHand);
    if (!this.dir || this.fetching.has(key)) return;
    const dir = this.dir;
    this.fetching.add(key);
    this.emitter.fire();
    try {
      await this.slot();
      const result = await fetchTicket(key, this.options(key));
      this.apply(dir, key, result, "fetch");
      this.failed.delete(key);
    } catch (err) {
      this.failed.add(key);
      this.log(`could not fetch ${key}: ${(err as Error).message}`);
      if (byHand) void vscode.window.showErrorMessage(`Could not fetch ${key}: ${(err as Error).message}`);
    } finally {
      this.fetching.delete(key);
      this.release();
      this.emitter.fire();
    }
  }

  /**
   * Reads a GitHub or GitLab issue through gh or glab, then has the summary model
   * write its gist. A bare #12 not yet confirmed is recorded only when `found` says
   * so: `onRead` hears whether it exists before anything is written.
   */
  private async fetchIssue(key: string, byHand: boolean, onRead?: (found: boolean) => void): Promise<void> {
    if (!this.dir || this.fetching.has(key)) return;
    const dir = this.dir;
    const cwd = this.cwd;
    this.fetching.add(key);
    this.emitter.fire();
    try {
      await this.slot();
      let read;
      try {
        read = await readIssue(key, issueContextOf(cwd), cwd);
      } finally {
        this.release();
      }
      if (this.dir !== dir) return;
      if (onRead && !read.facts.found) return onRead(false);
      const changed = applyFacts(this.records, key, read.facts, new Date().toISOString(), "fetch");
      this.save(changed);
      onRead?.(true);
      this.failed.delete(key);
      this.log(`read ${key}: ${read.facts.found ? (read.facts.links?.length ?? 0) + " links" : "not found"}`);
      if (!read.facts.found) return;
      await this.slot();
      try {
        const { gist, tokens } = await writeGist(key, read.facts, read.body, this.options(key));
        const r = this.records.get(key);
        if (this.dir !== dir || !r) return;
        r.gist = gist.replace(/\s+/g, " ").trim();
        this.save([key]);
        void this.context?.globalState.update(GIST_TOKENS_KEY, tokens);
      } catch (err) {
        this.log(`could not write the gist of ${key}: ${(err as Error).message}`);
      } finally {
        this.release();
      }
    } catch (err) {
      this.failed.add(key);
      this.log(`could not read ${key}: ${(err as Error).message}`);
      if (byHand) void vscode.window.showErrorMessage(`Could not read ${key}: ${(err as Error).message}`);
    } finally {
      this.fetching.delete(key);
      this.emitter.fire();
    }
  }

  /** Keeps what a tracker tool returned to Claude, read into the record's shape. */
  async capture(key: string, tool: string, text: string): Promise<void> {
    if (!this.dir || this.fetching.has(key) || !text.trim()) return;
    const dir = this.dir;
    this.fetching.add(key);
    this.emitter.fire();
    try {
      await this.slot();
      const result = await readToolResult(key, tool, text, this.options(key));
      // A tool that found nothing may have been asked the wrong way; keep what is known.
      if (result.facts.found) this.apply(dir, key, result, "claude");
    } catch (err) {
      this.log(`could not read ${tool} for ${key}: ${(err as Error).message}`);
    } finally {
      this.fetching.delete(key);
      this.release();
      this.emitter.fire();
    }
  }

  dispose(): void {
    this.stopWatching?.();
    this.emitter.dispose();
  }

  private options(key: string) {
    const c = vscode.workspace.getConfiguration("hitm");
    const ticketUrl = c.get<string>("ticketUrl", "");
    return {
      cwd: this.cwd,
      model: c.get<string>("summaryModel") || undefined,
      url: ticketLink(key, ticketUrl, this.records.get(key)?.url),
    };
  }

  private apply(dir: string, key: string, result: FetchResult, via: "fetch" | "claude"): void {
    if (this.dir !== dir) return;
    const changed = applyFacts(this.records, key, result.facts, new Date().toISOString(), via);
    this.save(changed);
    if (via === "fetch") void this.context?.globalState.update(TOKENS_KEY, result.tokens);
    this.log(`${via === "fetch" ? "fetched" : "read Claude's lookup of"} ${key}: ${result.facts.found ? (result.facts.links?.length ?? 0) + " links" : "not found"}, ${result.tokens} tokens`);
  }

  private save(keys: string[]): void {
    if (!this.dir) return;
    for (const key of keys) {
      const r = this.records.get(key);
      if (!r) continue;
      try {
        writeRecord(this.dir, r);
      } catch (err) {
        this.log(`could not write the record of ${key}: ${(err as Error).message}`);
      }
    }
    this.emitter.fire();
  }

  private slot(): Promise<void> {
    if (this.running < AT_ONCE) {
      this.running++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running = Math.max(0, this.running - 1);
  }
}

/** The window's tickets: one project per window. */
export const tickets = new Tickets();
