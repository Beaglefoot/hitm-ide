// The window's document references: the items the project's Markdown files
// define, read in the background and read again when a file changes. The panels
// send them to their pages and hear when they change.

import * as vscode from "vscode";
import { itemPrefixes } from "./core/documents.ts";
import { DocumentStore, watchMarkdown } from "./core/documentStore.ts";
import type { DocItem } from "./core/types.ts";

type Log = (line: string) => void;

export class Documents {
  private store?: DocumentStore;
  private stopWatching?: () => void;
  private current: DocItem[] = [];
  /** Reads in flight: one at a time, and one more queued when a change comes during it. */
  private reading?: Promise<void>;
  private again = false;
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private log: Log = () => {};

  init(log: Log): void {
    this.log = log;
  }

  get items(): DocItem[] {
    return this.current;
  }

  /** The item prefixes and the files that define them, for the markup prompt. */
  prefixes(): Array<{ prefix: string; files: string[] }> {
    return itemPrefixes(this.current);
  }

  /** Points at a project folder; nothing changes when it is the same one. */
  open(cwd: string): void {
    if (this.store?.cwd === cwd) return;
    this.stopWatching?.();
    this.store = new DocumentStore(cwd);
    this.current = [];
    this.stopWatching = watchMarkdown(cwd, () => this.refresh());
    this.refresh();
  }

  private refresh(): void {
    if (this.reading) {
      this.again = true;
      return;
    }
    const store = this.store!;
    this.reading = store
      .read()
      .then((items) => {
        if (store !== this.store) return;
        const first = !this.current.length;
        this.current = items;
        if (first) {
          const prefixes = itemPrefixes(items).map((p) => `${p.prefix} (${p.files.join(", ")})`);
          this.log(`read ${items.length} document items from ${store.cwd}${prefixes.length ? `; item prefixes ${prefixes.join(", ")}` : ""}`);
        }
        this.emitter.fire();
      })
      .catch((e: unknown) => this.log(`reading Markdown files failed: ${String(e)}`))
      .finally(() => {
        this.reading = undefined;
        if (this.again) {
          this.again = false;
          this.refresh();
        }
      });
  }
}

export const documents = new Documents();
