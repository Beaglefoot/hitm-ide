// The window's term index (P38): runs `places index` when the window opens a
// project with a term list, or a panel opens one, and again when its files or its
// term list change: Markdown, and code, whose comments the tool reads (P91). The
// tool reads only the files that changed, and runs glossary sync when the glossary
// or the list changed; this keeps what it left for the editor to show.

import { unwatchFile, watchFile } from "node:fs";
import * as vscode from "vscode";
import { watchFiles } from "./core/documentStore.ts";
import { indexPath, NO_GLOSSARY, readGlossary, runIndex, type GlossaryState } from "./core/termIndex.ts";

type Log = (line: string) => void;

/** A run shorter than this shows nothing in the status bar. */
const QUIET_MS = 1000;

export class TermIndex {
  private cwd?: string;
  private termsPath = "";
  private stopWatching?: () => void;
  private running?: Promise<void>;
  private again = false;
  private held = 0;
  private status?: vscode.StatusBarItem;
  private state: GlossaryState = NO_GLOSSARY;
  private readonly emitter = new vscode.EventEmitter<void>();
  readonly onDidChange = this.emitter.event;
  private log: Log = () => {};

  init(log: Log): void {
    this.log = log;
  }

  get glossary(): GlossaryState {
    return this.state;
  }

  /** The term list the index belongs to (`terms path`). */
  get list(): string {
    return this.termsPath;
  }

  /** Points at a project and its term list (`terms path`); nothing changes when they are the same. */
  open(cwd: string, termsPath: string): void {
    if (this.cwd === cwd && this.termsPath === termsPath) return;
    this.stopWatching?.();
    this.cwd = cwd;
    this.termsPath = termsPath;
    this.state = NO_GLOSSARY;
    this.emitter.fire();
    // ADR 20261209-150019: the index reads code comments too, so any file but the tool's own in .claude,
    // which a run writes; the tool skips what it does not read.
    const stopFiles = watchFiles(cwd, () => this.update(), (file) => !/^\.claude[\\/]/.test(file));
    const onList = () => this.update();
    watchFile(termsPath, { interval: 1000 }, onList);
    this.stopWatching = () => {
      stopFiles();
      unwatchFile(termsPath, onList);
    };
    this.update();
  }

  dispose(): void {
    this.stopWatching?.();
    this.status?.dispose();
    this.emitter.dispose();
  }

  /**
   * Holds the index back until the returned function is called, once a run under
   * way has finished: a rename of a term (P28) writes the files, then the term
   * list, and a glossary sync between the two would take the renamed glossary
   * entry for a new term.
   */
  async hold(): Promise<() => void> {
    this.held++;
    await this.running;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.held === 0 && this.again) {
        this.again = false;
        this.update();
      }
    };
  }

  /** Runs the index now: one run at a time, and one more queued when a change comes during it. */
  update(): void {
    if (!this.cwd) return;
    if (this.running || this.held) {
      this.again = true;
      return;
    }
    const cwd = this.cwd;
    const shown = setTimeout(() => this.showRunning(), QUIET_MS);
    this.running = runIndex(cwd)
      .then(async (error) => {
        if (error) this.log(`places index failed in ${cwd}: ${error}`);
        if (cwd !== this.cwd) return;
        const state = await readGlossary(indexPath(this.termsPath));
        if (JSON.stringify(state) === JSON.stringify(this.state)) return;
        this.state = state;
        if (state.problem) this.log(`glossary sync could not run: ${state.problem.split("\n")[0]}`);
        else if (state.conflicts.length) this.log(`glossary sync left ${state.conflicts.length} conflicts in ${state.path}`);
        this.emitter.fire();
      })
      .finally(() => {
        clearTimeout(shown);
        this.status?.hide();
        this.running = undefined;
        if (this.again && !this.held) {
          this.again = false;
          this.update();
        }
      });
  }

  private showRunning(): void {
    this.status ??= vscode.window.createStatusBarItem("hitm.termIndex", vscode.StatusBarAlignment.Left);
    this.status.name = "HITM term index";
    this.status.text = "$(sync~spin) Indexing terms";
    this.status.tooltip = "places index: finding where each term's words appear in the project's Markdown, code comments and conversations";
    this.status.show();
  }
}

export const termIndex = new TermIndex();
