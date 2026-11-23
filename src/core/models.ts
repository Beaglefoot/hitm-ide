// The model a conversation runs on: what the top bar shows, and the choices its
// quick pick offers. Free of VS Code and of the SDK's process.

import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk";

/** The row of the SDK's model list that stands for the user's Claude Code default. */
export const DEFAULT_MODEL = "default";

/**
 * The model to start a session with. A model picked for the conversation wins
 * over the `hitm.model` setting; the default row means no model, so Claude Code
 * picks its own. Undefined leaves it to Claude Code too.
 */
export function startModel(picked: string | undefined, setting: string | undefined): string | undefined {
  const model = picked ?? setting;
  return model && model !== DEFAULT_MODEL ? model : undefined;
}

/** The model id a choice runs on, such as `sonnet` → `claude-sonnet-5-5`; undefined is the default. */
export function resolveModel(choice: string | undefined, models: ModelInfo[]): string | undefined {
  const value = choice || DEFAULT_MODEL;
  const row = models.find((m) => m.value === value);
  return row ? (row.resolvedModel ?? row.value) : choice;
}

/**
 * The name the top bar shows for a model id, such as "Opus 5.5": from a row that
 * names the model itself, not the default row. Ids the list does not know show as
 * they are, without a context-window suffix such as `[1m]`.
 */
export function modelName(id: string, models: ModelInfo[]): string {
  const bare = id.replace(/\[[^\]]*\]$/, "");
  const named = models.filter((m) => m.value !== DEFAULT_MODEL);
  const row = named.find((m) => m.value === bare) ?? named.find((m) => m.resolvedModel === bare);
  return row?.displayName ?? bare;
}

export interface ModelChoice {
  value: string;
  label: string;
  description: string;
  current: boolean;
}

/**
 * The quick pick's rows: each model the session supports, the current one marked.
 * The current one is the choice made, or else the row that runs the model in use.
 */
export function modelChoices(models: ModelInfo[], choice: string | undefined, inUse: string | undefined): ModelChoice[] {
  const value = choice || DEFAULT_MODEL;
  const chosen = models.some((m) => m.value === value)
    ? value
    : models.find((m) => m.value !== DEFAULT_MODEL && m.resolvedModel === inUse)?.value;
  return models.map((m) => ({
    value: m.value,
    label: m.displayName,
    description: m.description,
    current: m.value === chosen,
  }));
}
