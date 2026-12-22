// Where the panel keeps conversations, per project folder in VS Code's global
// state: the main one, and the ones it put away when another took its place
// (New conversation, Continue), so the session picker can open them again with
// their numbers, side discussions and outline labels.

import type * as vscode from "vscode";
import { addArchived, type Archived, type Saved } from "./core/history.ts";
import type { Side } from "./core/side.ts";

/** Conversations kept per project besides the main one; older ones fall back to their transcripts. */
const MAX_ARCHIVED = 100;

const mainKey = (project: string) => `hitm.conversation:${project}`;
const indexKey = (project: string) => `hitm.archive:${project}`;
const archivedKey = (project: string, sessionId: string) => `hitm.archived:${project}:${sessionId}`;
/** Side discussions of sessions the panel keeps nothing else of, opened read-only (P42), by session. */
const sidesKey = (project: string) => `hitm.sides:${project}`;

export class Conversations {
  private readonly state: vscode.Memento;
  private readonly project: string;

  constructor(state: vscode.Memento, project: string) {
    this.state = state;
    this.project = project;
  }

  main(): Saved | undefined {
    return this.state.get<Saved>(mainKey(this.project));
  }

  saveMain(saved: Saved): Thenable<void> {
    return this.state.update(mainKey(this.project), saved);
  }

  private index(): Archived[] {
    return this.state.get<Archived[]>(indexKey(this.project)) ?? [];
  }

  /** Puts a conversation away; one with nothing in it is not kept. */
  async archive(saved: Saved): Promise<void> {
    if (!saved.entries.length) return;
    const item: Archived = { sessionId: saved.sessionId, at: Date.now(), sides: (saved.sides ?? []).map((s) => s.sessionId) };
    const { index, dropped } = addArchived(this.index(), item, MAX_ARCHIVED);
    await this.state.update(archivedKey(this.project, saved.sessionId), saved);
    for (const id of dropped) await this.state.update(archivedKey(this.project, id), undefined);
    await this.state.update(indexKey(this.project), index);
  }

  archived(sessionId: string): Saved | undefined {
    return this.state.get<Saved>(archivedKey(this.project, sessionId));
  }

  /** When the panel put the conversation away, if it did. */
  archivedAt(sessionId: string): number | undefined {
    return this.index().find((a) => a.sessionId === sessionId)?.at;
  }

  /** Saves a kept conversation again, such as with a new side discussion, leaving when it was put away as it was. */
  async update(saved: Saved): Promise<void> {
    const index = this.index();
    const item = index.find((a) => a.sessionId === saved.sessionId);
    if (!item) return;
    item.sides = (saved.sides ?? []).map((s) => s.sessionId);
    await this.state.update(archivedKey(this.project, saved.sessionId), saved);
    await this.state.update(indexKey(this.project), index);
  }

  private allSides(): Record<string, Side[]> {
    return this.state.get<Record<string, Side[]>>(sidesKey(this.project)) ?? {};
  }

  /** The side discussions of a session open read-only that the panel keeps no history of. */
  sidesOf(sessionId: string): Side[] | undefined {
    return this.allSides()[sessionId];
  }

  /** Keeps them, or drops them given none, as when the session becomes the main conversation. */
  saveSides(sessionId: string, sides: Side[] | undefined): Thenable<void> {
    const all = this.allSides();
    if (sides?.length) all[sessionId] = sides;
    else delete all[sessionId];
    return this.state.update(sidesKey(this.project), all);
  }

  /** The conversation a side discussion's session belongs to, and its number there: the main one, a kept one, or a session open read-only. */
  ownerOfSide(sideSession: string): { owner: string; id: number } | undefined {
    const kept = [this.main(), ...this.index().filter((a) => a.sides.includes(sideSession)).map((a) => this.archived(a.sessionId))];
    for (const saved of kept) {
      const side = saved?.sides?.find((s) => s.sessionId === sideSession);
      if (saved && side) return { owner: saved.sessionId, id: side.id };
    }
    for (const [owner, sides] of Object.entries(this.allSides())) {
      const side = sides.find((s) => s.sessionId === sideSession);
      if (side) return { owner, id: side.id };
    }
    return undefined;
  }

  /** Takes a conversation out of the archive, as it becomes the main one. */
  async take(sessionId: string): Promise<void> {
    await this.state.update(archivedKey(this.project, sessionId), undefined);
    await this.state.update(
      indexKey(this.project),
      this.index().filter((a) => a.sessionId !== sessionId),
    );
  }

  /** Side discussions' sessions, which open from their main conversation rather than the picker. */
  sideSessions(): Set<string> {
    const ids = new Set(this.index().flatMap((a) => a.sides));
    for (const s of this.main()?.sides ?? []) ids.add(s.sessionId);
    for (const sides of Object.values(this.allSides())) for (const s of sides) ids.add(s.sessionId);
    return ids;
  }
}
