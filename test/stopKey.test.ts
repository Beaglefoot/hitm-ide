import { test } from "node:test";
import assert from "node:assert/strict";
import { stopsTurn, type KeyPress } from "../src/core/stopKey.ts";

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({
  key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, ...mods,
});
const ctrlC = press("c", { ctrlKey: true });

test("Ctrl+C stops the turn anywhere in the panel while Claude works", () => {
  assert.equal(stopsTurn(ctrlC, "composer", true, false), true);
  assert.equal(stopsTurn(ctrlC, "page", true, false), true);
  // Caps Lock gives a capital letter.
  assert.equal(stopsTurn(press("C", { ctrlKey: true }), "page", true, false), true);
});

test("Ctrl+C does nothing when Claude is idle, and copies over a selection", () => {
  assert.equal(stopsTurn(ctrlC, "composer", false, false), false);
  assert.equal(stopsTurn(ctrlC, "page", true, true), false);
});

test("Cmd+C and other chords stay what they were", () => {
  assert.equal(stopsTurn(press("c", { metaKey: true }), "page", true, false), false);
  assert.equal(stopsTurn(press("c", { ctrlKey: true, shiftKey: true }), "page", true, false), false);
  assert.equal(stopsTurn(press("c"), "composer", true, false), false);
});

test("Esc stops the turn only from the composer", () => {
  assert.equal(stopsTurn(press("Escape"), "composer", true, false), true);
  assert.equal(stopsTurn(press("Escape"), "page", true, false), false);
  assert.equal(stopsTurn(press("Escape"), "composer", false, false), false);
});

test("a key that confirms an IME word never stops the turn", () => {
  assert.equal(stopsTurn(press("Escape", { isComposing: true }), "composer", true, false), false);
});
