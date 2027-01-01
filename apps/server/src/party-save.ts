import type { Character } from '@dnd/rules-engine';
import { GameEventSchema, type GameEvent } from '@dnd/shared';
import type { Database, SqlValue, Statement } from './db.ts';
import { EVENTS_KEPT } from './event-log.ts';
import { withScenarioIds } from './renamed-scenarios.ts';

/** A character with what the database knows about it: its own id and the user it belongs to. */
export interface SavedCharacter {
  /** Unique in the database. `character.id` is a short name, unique only within its party. */
  uid: string;
  /** Null for a character nobody owns yet, such as one from a save made before there were users. */
  ownerId: string | null;
  character: Character;
}

export interface SavedHero {
  name: string;
  classId: string;
  level: number;
  /** The classes taken after the first, each with its level; `level` counts them all. */
  classes?: Array<{ classId: string; level: number }>;
}

export interface SavedAdventure {
  id: string;
  /** By character uid. */
  heroes: Record<string, SavedHero>;
}

export interface LoadedParty {
  characters: SavedCharacter[];
  state: Record<string, unknown>;
  events: GameEvent[];
  /** The number of the last line of the log, also when that line could not be read. */
  lastSeq?: number;
  /** The adventure that has not ended. */
  adventure: SavedAdventure | null;
}

const RETRY_MS = [250, 1000, 5000, 15_000];

/**
 * One party's saved game: what was stored when the table opened, and a queue
 * that stores what happens after. The game itself runs in memory and never
 * waits for the database. Writes land in the order they were made, and the
 * writes of one move land together.
 */
export class PartySave {
  private queue: Statement[] = [];
  private writing: Promise<void> | null = null;
  private closing = false;
  private discarded = false;

  constructor(
    private readonly db: Database,
    readonly partyId: string,
    readonly loaded: LoadedParty,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  write(sql: string, params: readonly SqlValue[] = []): void {
    if (this.discarded) return;
    this.queue.push({ sql, params });
    this.writing ??= this.drain();
  }

  /** Stored events older than `before`, newest first, at most `limit`: the part of the story the running game no longer holds. */
  async olderEvents(before: number, limit: number): Promise<GameEvent[]> {
    await this.writing;
    const rows = await this.db.query<EventRow>('SELECT seq, at, type, payload FROM party_events WHERE party_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?', [this.partyId, before, limit]);
    return readable(rows);
  }

  /** Resolves when everything written so far is stored. */
  async flush(): Promise<void> {
    await this.writing;
  }

  /** Stores what is waiting. Unlike the running game, this gives up when the database does not answer. */
  async close(): Promise<void> {
    this.closing = true;
    await this.writing;
  }

  /** Stores nothing from now on: the saved game is being deleted, and a GM turn still running must not write it back. */
  discard(): void {
    this.discarded = true;
    this.queue = [];
  }

  private async drain(): Promise<void> {
    // The rest of the current move is still adding its writes: wait for it to finish.
    await Promise.resolve();
    let failures = 0;
    while (this.queue.length > 0) {
      const batch = this.queue;
      this.queue = [];
      try {
        await this.db.batch(batch);
        failures = 0;
      } catch (error) {
        this.onError(error);
        this.queue = [...batch, ...this.queue];
        if (this.closing) break;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS[Math.min(failures, RETRY_MS.length - 1)]));
        failures += 1;
      }
    }
    this.writing = null;
  }
}

interface EventRow {
  seq: number;
  at: string;
  type: string;
  payload: string;
}

const eventOf = (row: EventRow): GameEvent => GameEventSchema.parse({ ...(JSON.parse(row.payload) as object), type: row.type, seq: row.seq, at: row.at });

/** A line of the log that cannot be read stays where it is and is not shown: one of them must not close a table for good. */
const readable = (rows: readonly EventRow[], onUnreadable?: (error: unknown, seq: number) => void): GameEvent[] =>
  rows.flatMap((row) => {
    try {
      return [eventOf(row)];
    } catch (error) {
      onUnreadable?.(error, row.seq);
      return [];
    }
  });

/** Reads a party's saved game. */
export async function loadParty(db: Database, partyId: string, onError?: (error: unknown) => void, onUnreadable?: (error: unknown, seq: number) => void): Promise<PartySave> {
  const [characters, state, events, adventures] = await Promise.all([
    db.query<{ id: string; user_id: string | null; data: string }>(
      'SELECT id, user_id, data FROM characters WHERE party_id = ? ORDER BY position',
      [partyId],
    ),
    db.query<{ key: string; value: string }>('SELECT key, value FROM party_state WHERE party_id = ?', [partyId]),
    db.query<EventRow>(
      'SELECT seq, at, type, payload FROM party_events WHERE party_id = ? ORDER BY seq DESC LIMIT ?',
      [partyId, EVENTS_KEPT],
    ),
    db.query<{ id: string; heroes: string }>(
      'SELECT id, heroes FROM adventures WHERE party_id = ? AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1',
      [partyId],
    ),
  ]);
  const adventure = adventures[0];
  return new PartySave(
    db,
    partyId,
    {
      characters: characters.map((row) => ({ uid: row.id, ownerId: row.user_id, character: JSON.parse(row.data) as Character })),
      state: withScenarioIds(Object.fromEntries(state.map((row) => [row.key, JSON.parse(row.value) as unknown]))),
      events: readable(events.reverse(), onUnreadable),
      lastSeq: events.at(-1)?.seq ?? 0,
      adventure: adventure ? { id: adventure.id, heroes: JSON.parse(adventure.heroes) as SavedAdventure['heroes'] } : null,
    },
    onError,
  );
}

/** A game that is not kept, for tests, trial runs and practice fights. */
export function unsavedParty(characters: SavedCharacter[] = []): PartySave {
  const nowhere: Database = { query: async () => [], batch: async () => {}, close: async () => {} };
  return new PartySave(nowhere, 'unsaved', { characters, state: {}, events: [], adventure: null });
}
