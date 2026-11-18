// Keys that stop the turn, as the Stop button does: Ctrl+C anywhere in the panel,
// Esc in the composer.

/** The parts of a key press that decide whether it stops the turn. */
export interface KeyPress {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing: boolean;
}

/**
 * Whether a key press stops the turn. Only while Claude works, and never over a
 * selection: Ctrl+C is the copy key on Windows and Linux, so a selection copies.
 * Ctrl+C on every platform, so Cmd+C stays copy on macOS.
 */
export function stopsTurn(e: KeyPress, where: "composer" | "page", working: boolean, selection: boolean): boolean {
  if (!working || e.isComposing || selection) return false;
  const plain = !e.metaKey && !e.altKey && !e.shiftKey;
  if (e.key.toLowerCase() === "c" && e.ctrlKey && plain) return true;
  return where === "composer" && e.key === "Escape" && !e.ctrlKey && plain;
}
