// Search conversations (P67): a quick pick that runs `places search` as the user types
// and lists the messages that hold the text, as they are found; a pick opens the
// panel at the message.

import * as vscode from "vscode";
import { spawn, type ChildProcess } from "node:child_process";
import { binary } from "./core/commands.ts";
import { hitPlace, lineSplitter, parseHit, sideOfHit, type SearchHit } from "./core/conversationSearch.ts";
import { ago } from "./core/history.ts";
import { log, projectDir } from "./panel.ts";
import { openSession, openSideMessage } from "./sessions.ts";

const DEBOUNCE_MS = 250;
const MIN_LENGTH = 2;
/** More than anyone reads in a quick pick: the run stops there. */
const MAX_HITS = 500;

interface HitItem extends vscode.QuickPickItem {
  hit: SearchHit;
}

export function registerConversationSearch(context: vscode.ExtensionContext): void {
  context.subscriptions.push(vscode.commands.registerCommand("hitm.searchConversations", () => searchConversations()));
}

function searchConversations(): void {
  const cwd = projectDir();
  const pick = vscode.window.createQuickPick<HitItem>();
  pick.title = "Search conversations";
  pick.placeholder = "Text the user or Claude wrote in this project's conversations";
  pick.matchOnDescription = true;
  let run: ChildProcess | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    run?.kill();
    run = undefined;
  };

  // ADR 20261218-170603: each search reads the transcripts afresh, and nothing is kept;
  // results show as they are found.
  const search = (text: string) => {
    stop();
    pick.items = [];
    const needle = text.trim();
    if (needle.length < MIN_LENGTH) {
      pick.busy = false;
      pick.title = "Search conversations";
      return;
    }
    const items: HitItem[] = [];
    const now = Date.now();
    const child = spawn(binary("places"), ["search", "--json", needle], { cwd });
    run = child;
    pick.busy = true;
    const split = lineSplitter((line) => {
      const hit = parseHit(line);
      if (!hit || run !== child) return;
      // ADR 20261218-170554: a place in a conversation shows its session, the message's number, who wrote it, and its line.
      items.push({ label: hit.text, description: `${hitPlace(hit)} · ${ago(hit.modified, now)}`, alwaysShow: true, hit });
      if (items.length >= MAX_HITS) child.kill();
    });
    // Lines arrive in bursts: the list is redrawn at most every 100 ms.
    let shown = 0;
    const show = setInterval(() => {
      if (run === child && items.length !== shown) pick.items = [...items];
      shown = items.length;
    }, 100);
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => split.push(chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    const done = (error?: string) => {
      clearInterval(show);
      if (run !== child) return;
      split.end();
      run = undefined;
      pick.busy = false;
      pick.items = [...items];
      if (error) log(`places search failed: ${error}`);
      pick.title = error
        ? "Search conversations: places search failed (see the HITM log)"
        : items.length
          ? `Search conversations: ${items.length}${items.length >= MAX_HITS ? "+" : ""} message${items.length === 1 ? "" : "s"}`
          : `Search conversations: no message holds “${needle}”`;
    };
    child.on("error", (err) => done(err.message));
    child.on("close", (code, signal) => done(code && !signal ? stderr.trim() || `exit ${code}` : undefined));
  };

  pick.onDidChangeValue((value) => {
    clearTimeout(timer);
    timer = setTimeout(() => search(value), DEBOUNCE_MS);
  });
  pick.onDidAccept(() => {
    const hit = pick.selectedItems[0]?.hit;
    if (!hit) return;
    pick.hide();
    void openHit(hit);
  });
  pick.onDidHide(() => {
    stop();
    pick.dispose();
  });
  pick.show();
}

/**
 * Opens the panel at a hit's message (ADR 20261216-144052: the one entry point); a
 * side discussion's message in its side panel (ADR 20261218-170606), else, when no
 * conversation here has that side discussion, its session read-only.
 */
async function openHit(hit: SearchHit): Promise<void> {
  const side = sideOfHit(hit);
  if (side && (await openSideMessage(hit.session, side.n))) return;
  await openSession(hit.session, hit.message);
}
