// Propose term, on text selected in a conversation panel (P74): asks the idea and
// the term, then files the entry with `terms propose`, as Claude would. The term
// list's watcher brings the new entry to every panel.

import { execFile } from "node:child_process";
import * as vscode from "vscode";
import { binary } from "./core/commands.ts";
import { entryWithWord, hasFlag, proposable, proposeArgs } from "./core/proposeTerm.ts";
import type { TermEntry } from "./core/types.ts";

/**
 * Asks for the idea WORD names and the term to recommend, then runs `terms propose`
 * in CWD under SESSION, which records the session's newest message as the entry's
 * origin. Returns what `terms` printed, or undefined when the user cancelled or it failed.
 */
export async function askProposeTerm(cwd: string, session: string, selection: string, terms: TermEntry[]): Promise<string | undefined> {
  const word = proposable(selection);
  if (!word) return undefined;
  const taken = entryWithWord(terms, word);
  if (taken) {
    void vscode.window.showInformationMessage(`"${word}" is already a word of T${taken.id}.`);
    return undefined;
  }
  const flagged = (s: string) => (hasFlag(s) ? "Leave out -w, -r and @ on their own: terms reads them as options." : undefined);
  const idea = await vscode.window.showInputBox({
    title: `Propose a term: "${word}"`,
    prompt: "The idea it names, in one sentence",
    placeHolder: "The small card that pops up over a word to remind its meaning",
    validateInput: (s) => (s.trim() ? flagged(s) : "Say what the idea is."),
  });
  if (!idea?.trim()) return undefined;

  const other = "$(edit) Another word…";
  const picked = await vscode.window.showQuickPick([{ label: word, description: "the selected word" }, { label: other, description: "it becomes a word of the entry too" }], {
    title: `Propose a term: "${word}"`,
    placeHolder: "The term to recommend",
  });
  if (!picked) return undefined;
  let rec = word;
  if (picked.label === other) {
    const typed = await vscode.window.showInputBox({
      title: `Propose a term: "${word}"`,
      prompt: `The term to recommend; "${word}" stays a word of the entry`,
      validateInput: (s) => {
        if (!s.trim()) return "Type the term.";
        const t = entryWithWord(terms, s.trim());
        return t ? `Already a word of T${t.id}.` : flagged(s);
      },
    });
    if (!typed?.trim()) return undefined;
    rec = typed.replace(/\s+/g, " ").trim();
  }
  const words = rec.toLowerCase() === word.toLowerCase() ? [word] : [word, rec];
  return new Promise((resolve) => {
    // ADR 20261217-192308: under the panel's session, `terms` records its newest message as the origin.
    const env = { ...process.env, CLAUDE_CODE_SESSION_ID: session };
    execFile(binary("terms"), proposeArgs(idea, words, rec), { cwd, env, timeout: 15_000 }, (err, stdout, stderr) => {
      const said = `${stdout}${stderr}`.trim();
      if (err) {
        void vscode.window.showErrorMessage(said || `terms propose failed: ${err.message}`);
        resolve(undefined);
        return;
      }
      void vscode.window.showInformationMessage(said);
      resolve(said);
    });
  });
}

/** What Claude is told with the next message, so it knows the entry is there. */
export function proposedNote(output: string): string {
  return `(In the panel, the user proposed a term from selected text with \`terms propose\`. Output:)\n\`\`\`text\n${output}\n\`\`\``;
}
