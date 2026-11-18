// The window's ticket records: read from and written to the project's .claude/tickets/,
// with citations from the conversation and fetches from the tracker. The panels, the
// sidebar and the graph read them here and hear when they change.

import * as vscode from "vscode";
import { isListedPrefix } from "./core/markup.ts";
import { formatTokens } from "./core/side.ts";
import { fetchTicket, readToolResult, type FetchResult } from "./core/ticketFetch.ts";
import { addCitation, applyFacts, emptyRecord, ticketCard, type Citation, type TicketRecord } from "./core/tickets.ts";
import { readRecords, watchRecords, writeRecord } from "./core/ticketStore.ts";
import type { MarkupSettings, TicketCard } from "./core/types.ts";

/** What a fetch read last time, measured; used for the cost hint until one runs here. */
const FIRST_GUESS = 41_000;
const TOKENS_KEY = "hitm.ticketFetchTokens";
/** Fetches at once; the rest wait. */
const AT_ONCE = 2;

type Log = (line: string) => void;

export class Tickets {
  private dir?: string;
  private cwd = "";
  private records = new Map<string, TicketRecord>();
  private readonly fetching = new Set<string>();
  /** Keys whose automatic fetch failed in this window; Fetch still tries them. */
  private readonly failed = new Set<string>();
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
    return [...this.records.values()].map((r) => ticketCard(r, this.fetching.has(r.key)));
  }

  /** What one fetch costs, worded for a button: the last fetch's size. */
  fetchCost(): string {
    const n = this.context?.globalState.get<number>(TOKENS_KEY) ?? FIRST_GUESS;
    return `${formatTokens(n)} tokens, mostly cached`;
  }

  /**
   * Records that a message cites a key. A key never fetched is fetched in the
   * background when its prefix is listed in hitm.ticketPrefixes and `fetch` allows it.
   */
  cite(key: string, citation: Citation, settings: MarkupSettings, fetch: boolean): void {
    if (!this.dir) return;
    const r = this.records.get(key) ?? emptyRecord(key);
    this.records.set(key, r);
    if (addCitation(r, citation)) this.save([key]);
    if (fetch && !r.fetched && !this.failed.has(key) && isListedPrefix(key, settings)) void this.fetch(key, false);
  }

  /** Fetches a ticket now, from Fetch in a card, the sidebar or the graph. */
  async fetch(key: string, byHand = true): Promise<void> {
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
      url: ticketUrl ? ticketUrl.replace("{key}", encodeURIComponent(key)) : this.records.get(key)?.url,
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
