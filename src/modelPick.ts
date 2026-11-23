// The model in a panel's top bar, and the quick pick that switches it. One per
// session: the main panel's and each side discussion panel's.

import * as vscode from "vscode";
import { modelChoices, modelName, resolveModel, startModel } from "./core/models.ts";
import type { ClaudeSession } from "./core/session.ts";
import type { ToWebview } from "./core/types.ts";
import { modelsFor } from "./completion.ts";

/** The `hitm.model` setting; empty leaves the model to Claude Code. */
export const modelSetting = (): string | undefined => vscode.workspace.getConfiguration("hitm").get<string>("model") || undefined;

export interface ModelHost {
  cwd: string;
  session(): ClaudeSession;
  /** The model picked for this conversation, kept with it; undefined until one is. */
  picked(): string | undefined;
  setPicked(value: string): void;
  post(message: ToWebview): void;
}

export class ModelPick {
  /** The model id the session last reported, or set by a switch since. */
  private inUse?: string;
  private readonly host: ModelHost;

  constructor(host: ModelHost) {
    this.host = host;
  }

  /** The session's process reported its model. */
  reported(id: string): void {
    this.inUse = id;
    void this.post();
  }

  /** Sends the top bar its model: the one in use, or before the first message the one the session will start on. */
  async post(): Promise<void> {
    const models = await modelsFor(this.host.cwd);
    const id = this.inUse ?? resolveModel(startModel(this.host.picked(), modelSetting()), models);
    this.host.post({ type: "model", model: id ? { id, name: modelName(id, models) } : null });
  }

  async pick(): Promise<void> {
    const models = await modelsFor(this.host.cwd);
    if (!models.length) {
      void vscode.window.showErrorMessage("Claude Code did not list its models; see the HITM output for why.");
      return;
    }
    const rows = modelChoices(models, this.host.picked() ?? modelSetting(), this.inUse);
    const chosen = await vscode.window.showQuickPick(
      rows.map((r) => ({ label: r.current ? `$(check) ${r.label}` : r.label, description: r.description, value: r.value })),
      { title: "Model for this conversation", placeHolder: "Used from the next message on" },
    );
    if (!chosen) return;
    try {
      await this.host.session().setModel(startModel(chosen.value, undefined));
    } catch (err) {
      void vscode.window.showErrorMessage(`Switching the model failed: ${(err as Error).message ?? err}`);
      return;
    }
    this.host.setPicked(chosen.value);
    this.inUse = resolveModel(chosen.value, models);
    await this.post();
  }
}
