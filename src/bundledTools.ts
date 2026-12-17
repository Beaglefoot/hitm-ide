// The tools the extension ships in dist/bin (`terms`), for VS Code's terminals, and the
// Python 3 they need, which the extension cannot ship.

import * as vscode from "vscode";
import { execFile } from "node:child_process";
import { delimiter } from "node:path";
import { bundledBin } from "./core/commands.ts";

export function registerBundledTools(context: vscode.ExtensionContext, log: (line: string) => void): void {
  if (!bundledBin) return;
  // ADR 20261217-102448: the bundled `terms`'s folder goes first on PATH in
  // VS Code's terminals, so `claude` run there gets the same copy; nothing is written to
  // the home folder, and a link the terms plugin made stays as it is.
  const env = context.environmentVariableCollection;
  env.description = "Puts the `terms` tool HITM ships first on PATH.";
  env.prepend("PATH", bundledBin + delimiter);
  void checkPython(log);
}

/** Says once a window, when `python3` is missing or older than 3.9, that `terms` cannot run. */
async function checkPython(log: (line: string) => void): Promise<void> {
  const problem = await new Promise<string | undefined>((resolve) =>
    execFile("python3", ["-c", "import sys; print(sys.version.split()[0]); sys.exit(sys.version_info < (3, 9))"], { timeout: 10_000 }, (err, stdout) => {
      if (!err) return resolve(undefined);
      const version = stdout.trim();
      resolve(version ? `python3 is ${version}` : "python3 was not found on PATH");
    }),
  );
  if (!problem) return;
  log(`terms cannot run: ${problem}`);
  void vscode.window.showErrorMessage(
    `HITM's \`terms\` tool needs Python 3.9 or later, and ${problem}. Until it is installed, HITM cannot read term words in code comments, keep the term index, or change the term list.`,
  );
}
