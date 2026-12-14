// A manual test's window (P95). In a development window only (F5, or the
// manual-test skill's `code --extensionDevelopmentPath`), HITM opens what
// .claude/manual-test.json names: files at a line, sessions read-only at a
// message. When the file changes, the window reloads, so a rebuild comes up with
// the same tabs; `"close": true` closes it. .claude/manual-test.window holds the
// extension host's process id while the window is open, so the skill knows
// whether to start one or rewrite the setup. Normal use reads neither file.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import * as vscode from "vscode";
import { parseSetup, SETUP_FILE, WINDOW_FILE, type Setup } from "./core/manualTest.ts";
import { log, projectDir } from "./panel.ts";
import { openSession } from "./sessions.ts";

export function registerManualTest(context: vscode.ExtensionContext): void {
  if (context.extensionMode !== vscode.ExtensionMode.Development) return;
  const root = projectDir();
  const setupPath = join(root, SETUP_FILE);
  const windowPath = join(root, WINDOW_FILE);
  void mkdir(dirname(windowPath), { recursive: true })
    .then(() => writeFile(windowPath, `${process.pid}\n`))
    .catch(() => undefined);
  context.subscriptions.push({ dispose: () => void rm(windowPath, { force: true }) });

  void read(setupPath, root).then((setup) => {
    if (setup && !setup.close) return open(setup);
  });

  // Rewritten by the skill: after a rebuild, or when the test is over.
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(dirname(setupPath)), "manual-test.json"));
  let pending: ReturnType<typeof setTimeout> | undefined;
  const changed = () => {
    clearTimeout(pending);
    pending = setTimeout(async () => {
      const setup = await read(setupPath, root);
      if (!setup) return;
      await vscode.commands.executeCommand(setup.close ? "workbench.action.closeWindow" : "workbench.action.reloadWindow");
    }, 300);
  };
  context.subscriptions.push(watcher, watcher.onDidChange(changed), watcher.onDidCreate(changed), { dispose: () => clearTimeout(pending) });
}

async function read(path: string, root: string): Promise<Setup | undefined> {
  const text = await readFile(path, "utf8").catch(() => undefined);
  if (text === undefined) return undefined;
  const setup = parseSetup(text, root);
  if (!setup) log(`${SETUP_FILE} is not a JSON object`);
  return setup;
}

/** Opens the setup's files as kept tabs, each at its place, then its sessions; the first file ends up in front. */
async function open(setup: Setup): Promise<void> {
  for (const s of setup.sessions) {
    await openSession(s.id, s.message).catch((err: Error) => log(`manual test: could not open session ${s.id}: ${err.message}`));
  }
  for (const f of [...setup.files].reverse()) {
    const at = new vscode.Position(f.line - 1, f.column - 1);
    try {
      await vscode.window.showTextDocument(vscode.Uri.file(f.path), { preview: false, viewColumn: vscode.ViewColumn.One, selection: new vscode.Range(at, at) });
    } catch (err) {
      log(`manual test: could not open ${f.path}: ${(err as Error).message}`);
    }
  }
}
