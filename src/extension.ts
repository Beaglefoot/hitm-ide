import * as vscode from "vscode";
import { ConversationPanel, log, VIEW_TYPE } from "./panel.ts";
import { registerOutline } from "./outlineView.ts";
import { registerSessions } from "./sessions.ts";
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

export function activate(context: vscode.ExtensionContext): void {
  registerBundledTools(context, log);
  tickets.init(context, log);
  documents.init(log);
  termIndex.init(log);
  editorThemes.init(context, log);
  registerSidebar(context);
  registerOutline(context);
  registerSessions(context);
  registerGlossaryConflicts(context);
  registerTermsServer(context);
  registerManualTest(context);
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
    // A side panel needs the main one, which holds its state.
    vscode.window.registerWebviewPanelSerializer(SIDE_VIEW_TYPE, {
      async deserializeWebviewPanel(panel, state: { sideId?: number } | undefined) {
        const main = ConversationPanel.current ?? ConversationPanel.show(context);
        if (state?.sideId) main.openSide(state.sideId, panel);
        else panel.dispose();
      },
    }),
  );
}

export function deactivate(): void {}
