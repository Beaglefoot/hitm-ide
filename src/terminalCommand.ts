// A slash command Claude Code shows only in its terminal UI, such as `/mcp` or
// `/permissions`, opened where it does show it: a VS Code terminal running the same
// `claude` the panel runs, with the command as its first message. It is a fresh
// session of its own, so it never runs the panel's session a second time.

import * as vscode from "vscode";
import { claudeCode } from "./core/claudeCode.ts";

/** Opens TYPED, such as `/mcp`, in a terminal in CWD; returns the line the conversation shows about it. */
export async function openInTerminal(typed: string, cwd: string): Promise<string> {
  const claude = await claudeCode();
  if ("error" in claude) return `Claude Code shows ${typed} only in its terminal, and it could not be started: ${claude.error}`;
  const name = typed.split(/\s+/)[0];
  // ADR 20261222-161109: the same `claude` as the panel's, in a new session, never the panel's own.
  const terminal = vscode.window.createTerminal({ name: `Claude Code ${name}`, cwd, shellPath: claude.path, shellArgs: [typed] });
  terminal.show();
  return `Claude Code shows ${name} only in its terminal, so it opened there, in a session of its own.`;
}
