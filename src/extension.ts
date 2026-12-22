import { existsSync } from "node:fs";
import * as vscode from "vscode";
import { locate } from "./core/snapshot.ts";
import { ConversationPanel, log, VIEW_TYPE, workspaceDir } from "./panel.ts";
import { startOriginArchive } from "./originArchive.ts";
import { registerOutline } from "./outlineView.ts";
import { registerSessions, reviveSide } from "./sessions.ts";
import { registerConversationSearch } from "./conversationSearch.ts";
import { registerSidebar } from "./sidebarView.ts";
import { SIDE_VIEW_TYPE } from "./sidePanel.ts";
import { tickets } from "./tickets.ts";
import { documents } from "./documents.ts";
import { termIndex } from "./termIndex.ts";
import { registerGlossaryConflicts } from "./glossaryConflicts.ts";
import { registerTermsServer } from "./termsClient.ts";
import { registerManualTest } from "./manualTest.ts";
import { editorThemes } from "./theme.ts";
import { registerBundledTools } from "./bundledTools.ts";
import { setClaudePath } from "./core/claudeCode.ts";

export function activate(context: vscode.ExtensionContext): void {
  registerBundledTools(context, log);
  // The panel runs the Claude Code installed on the machine; hitm.claudePath names one off PATH.
  const claudePath = () => setClaudePath(vscode.workspace.getConfiguration("hitm").get<string>("claudePath"));
  claudePath();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => e.affectsConfiguration("hitm.claudePath") && claudePath()));
  tickets.init(context, log);
  documents.init(log);
  termIndex.init(log);
  editorThemes.init(context, log);
  registerSidebar(context);
  registerOutline(context);
  registerSessions(context);
  registerConversationSearch(context);
  registerGlossaryConflicts(context);
  registerTermsServer(context);
  registerManualTest(context);
  // P43: the transcripts origins name are archived, so Claude Code's cleanup leaves Go to origin working.
  const project = workspaceDir();
  if (project) context.subscriptions.push(startOriginArchive(project, log));
  // ADR 20261216-144049: the index, and the glossary's conflicts with it, are kept from the window's
  // start in a project with a term list; a panel opening the same project changes nothing.
  if (project) {
    void locate(project, "").then((where) => {
      if (existsSync(where.terms)) termIndex.open(project, where.terms);
    });
  }
  context.subscriptions.push(
    { dispose: () => tickets.dispose() },
    { dispose: () => termIndex.dispose() },
    vscode.commands.registerCommand("hitm.openConversation", () => ConversationPanel.show(context)),
    vscode.commands.registerCommand("hitm.newConversation", async () => {
      await ConversationPanel.show(context).reset();
    }),
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(panel) {
        ConversationPanel.revive(panel, context);
      },
    }),
    // A side panel needs the conversation that holds its state: the main one, or a session open read-only (P42).
    vscode.window.registerWebviewPanelSerializer(SIDE_VIEW_TYPE, {
      async deserializeWebviewPanel(panel, state: { sideId?: number; of?: string } | undefined) {
        if (state?.sideId && state.of) return reviveSide(state.of, state.sideId, panel);
        const main = ConversationPanel.current ?? ConversationPanel.show(context);
        if (state?.sideId) main.openSide(state.sideId, panel);
        else panel.dispose();
      },
    }),
  );
}

export function deactivate(): void {}
