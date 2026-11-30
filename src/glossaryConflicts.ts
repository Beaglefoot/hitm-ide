// The conflicts glossary sync leaves, as diagnostics on the glossary's entries
// (they show in the Problems panel too), with each way to settle one as a quick
// fix that runs `terms glossary sync --take`. The term index keeps them current.

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { conflictMarks, takeSide, type Side } from "./core/termIndex.ts";
import { termIndex } from "./termIndex.ts";

const SOURCE = "terms";
const TAKE = "hitm.glossaryTake";

/** The project the term list belongs to: `<project>/.claude/terms.json`. */
function projectOf(termsPath: string): string {
  return dirname(dirname(termsPath));
}

export function registerGlossaryConflicts(context: vscode.ExtensionContext): void {
  const diagnostics = vscode.languages.createDiagnosticCollection("hitm-glossary");
  let marked: vscode.Uri | undefined;

  const show = async () => {
    const state = termIndex.glossary;
    diagnostics.clear();
    if (!state.path || (!state.problem && !state.conflicts.length)) return;
    const uri = vscode.Uri.file(join(projectOf(termIndex.list), state.path));
    const text = await readFile(uri.fsPath, "utf8").catch(() => "");
    diagnostics.set(uri, conflictMarks(state, text).map((m) => {
      const d = new vscode.Diagnostic(new vscode.Range(m.line, 0, m.line, m.end), m.message, vscode.DiagnosticSeverity.Warning);
      d.source = SOURCE;
      d.code = m.term;
      return d;
    }));
    marked = uri;
  };

  const fixes: vscode.CodeActionProvider = {
    provideCodeActions(document, _range, ctx) {
      if (!marked || document.uri.fsPath !== marked.fsPath) return [];
      const conflicts = termIndex.glossary.conflicts;
      return ctx.diagnostics
        .filter((d) => d.source === SOURCE && typeof d.code === "string" && d.code)
        .flatMap((d) => {
          const c = conflicts.find((x) => x.term === d.code);
          return (c?.choices ?? []).map((choice) => {
            const action = new vscode.CodeAction(choice.does, vscode.CodeActionKind.QuickFix);
            action.diagnostics = [d];
            action.command = { title: choice.does, command: TAKE, arguments: [choice.take, c!.term] };
            return action;
          });
        });
    },
  };

  context.subscriptions.push(
    diagnostics,
    termIndex.onDidChange(() => void show()),
    vscode.languages.registerCodeActionsProvider({ scheme: "file", language: "markdown" }, fixes, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    }),
    vscode.commands.registerCommand(TAKE, async (side: Side, term: string) => {
      const error = await takeSide(projectOf(termIndex.list), side, term);
      if (error) void vscode.window.showErrorMessage(`terms glossary sync: ${error}`);
      termIndex.update();
    }),
  );
}
