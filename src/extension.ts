import * as vscode from "vscode";
import { ConversationPanel, VIEW_TYPE } from "./panel.ts";
import { SIDE_VIEW_TYPE } from "./sidePanel.ts";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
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
