import * as vscode from "vscode";
import { ConversationPanel, VIEW_TYPE } from "./panel.ts";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand("hitm.openConversation", () => ConversationPanel.show(context)),
    vscode.commands.registerCommand("hitm.newConversation", async () => {
      ConversationPanel.show(context);
      await ConversationPanel.current?.reset();
    }),
    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(panel) {
        ConversationPanel.revive(panel, context);
      },
    }),
  );
}

export function deactivate(): void {}
