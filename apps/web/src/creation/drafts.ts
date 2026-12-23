import type { AbilityState } from './abilities.ts';
import type { Draft } from './api.ts';

/** A character somebody began and did not finish. This browser keeps it, for the server it was begun on. */
export interface SavedDraft {
  id: string;
  savedAt: number;
  draft: Draft;
  abilities: AbilityState;
  step: string;
  visited: string[];
}

/** More than anybody works on at once; the oldest makes room. */
const MOST = 6;
const keyOf = (serverUrl: string) => `dnd.characterDrafts.${serverUrl}`;

/** The drafts of this browser, the last one first. What another version wrote and this one cannot read stays out. */
export function readDrafts(serverUrl: string): SavedDraft[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyOf(serverUrl)) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return (saved as SavedDraft[]).filter((one) => one?.draft && one.abilities?.picks && one.abilities.bought && Array.isArray(one.abilities.pool) && Array.isArray(one.visited));
  } catch {
    return [];
  }
}

function writeDrafts(serverUrl: string, drafts: readonly SavedDraft[]): void {
  try {
    if (drafts.length > 0) window.localStorage.setItem(keyOf(serverUrl), JSON.stringify(drafts.slice(0, MOST)));
    else window.localStorage.removeItem(keyOf(serverUrl));
  } catch {
    // Private browsing: the draft lasts as long as the screen.
  }
}

export const saveDraft = (serverUrl: string, draft: SavedDraft): void =>
  writeDrafts(serverUrl, [draft, ...readDrafts(serverUrl).filter(({ id }) => id !== draft.id)]);

export const dropDraft = (serverUrl: string, id: string): void =>
  writeDrafts(serverUrl, readDrafts(serverUrl).filter((one) => one.id !== id));
