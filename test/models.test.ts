import { test } from "node:test";
import assert from "node:assert/strict";
import type { ModelInfo } from "@anthropic-ai/claude-agent-sdk";
import { modelChoices, modelName, resolveModel, startModel } from "../src/core/models.ts";

// As Claude Code lists them: a default row, aliases, and full ids.
const models: ModelInfo[] = [
  { value: "default", resolvedModel: "claude-opus-5-5", displayName: "Default (recommended)", description: "Opus 5.5 · Best for everyday, complex tasks" },
  { value: "opus", resolvedModel: "claude-opus-5-5", displayName: "Opus 5.5", description: "For complex work and everyday tasks" },
  { value: "sonnet", resolvedModel: "claude-sonnet-5-5", displayName: "Sonnet 5.5", description: "Most efficient for simpler tasks" },
  { value: "claude-opus-4-8", resolvedModel: "claude-opus-4-8", displayName: "Opus 4.8", description: "Best for everyday, complex tasks" },
];

test("a model picked for the conversation wins over the setting; the default row means none", () => {
  assert.equal(startModel("sonnet", "claude-opus-4-8"), "sonnet");
  assert.equal(startModel(undefined, "claude-opus-4-8"), "claude-opus-4-8");
  assert.equal(startModel("default", "claude-opus-4-8"), undefined);
  assert.equal(startModel(undefined, undefined), undefined);
});

test("a choice resolves to the model it runs on; no choice is the default's", () => {
  assert.equal(resolveModel("sonnet", models), "claude-sonnet-5-5");
  assert.equal(resolveModel(undefined, models), "claude-opus-5-5");
  assert.equal(resolveModel("claude-unlisted-1", models), "claude-unlisted-1");
});

test("the bar names a model by its own row, not the default row", () => {
  assert.equal(modelName("claude-opus-5-5", models), "Opus 5.5");
  assert.equal(modelName("claude-opus-4-8", models), "Opus 4.8");
  assert.equal(modelName("claude-opus-5-5[1m]", models), "Opus 5.5");
  assert.equal(modelName("claude-unlisted-1", models), "claude-unlisted-1");
});

test("the quick pick marks the choice made, or else the row of the model in use", () => {
  const current = (choice?: string, inUse?: string) => modelChoices(models, choice, inUse).filter((c) => c.current).map((c) => c.value);
  assert.deepEqual(current("sonnet"), ["sonnet"]);
  assert.deepEqual(current(undefined), ["default"]);
  assert.deepEqual(current("claude-opus-4-8-unlisted", "claude-opus-4-8"), ["claude-opus-4-8"]);
});
