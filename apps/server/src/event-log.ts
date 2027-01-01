import { GameEventSchema, type GameEvent, type NewGameEvent } from '@dnd/shared';
import type { PartySave } from './party-save.ts';

type Listener = (event: GameEvent) => void;

/** How many events stay in memory: more than the GM or a joining player is ever shown. */
export const EVENTS_KEPT = 500;
/** How many stored events a look into the past reads at a time. */
const HISTORY_PAGE = 2000;

/**
 * Which part of the log belongs to the story being played. A party that changes
 * its scenario starts another story, and one that comes back to a scenario goes
 * on with the story it left.
 */
export interface StoryBounds {
  /** The number of the last event before the party set out on this story, or came back to it. */
  since: number;
  /** What was told of it before the party left it. */
  before: GameEvent[];
}

/** The single place game events are written. Subscribers get each event after it is handed to the save. */
export class EventLog {
  private readonly listeners = new Set<Listener>();
  private readonly events: GameEvent[];
  private bounds: StoryBounds = { since: 0, before: [] };
  private last: number;

  constructor(private readonly save: PartySave) {
    this.events = [...save.loaded.events];
    this.last = save.loaded.lastSeq ?? this.events.at(-1)?.seq ?? 0;
  }

  append(event: NewGameEvent): GameEvent {
    const at = new Date().toISOString();
    const seq = this.last + 1;
    const stored = GameEventSchema.parse({ ...event, seq, at });
    const { type, ...payload } = event;
    this.save.write('INSERT INTO party_events (party_id, seq, at, type, payload) VALUES (?, ?, ?, ?, ?)', [
      this.save.partyId,
      seq,
      at,
      type,
      JSON.stringify(payload),
    ]);
    this.last = seq;
    this.events.push(stored);
    if (this.events.length > EVENTS_KEPT) this.events.shift();
    for (const listener of this.listeners) listener(stored);
    return stored;
  }

  /** The latest events, whatever story they belong to, oldest first. At most `EVENTS_KEPT`. */
  latest(limit: number): GameEvent[] {
    return this.events.slice(-limit);
  }

  /**
   * Everything that ever happened at this table, newest first, in pages: first what is in memory, then what only
   * the save still holds. Events numbered `before` and later are left out.
   */
  async *history(before = Infinity): AsyncGenerator<GameEvent[]> {
    const held = this.events.filter((event) => event.seq < before).reverse();
    if (held.length > 0) yield held;
    let oldest = Math.min(before, this.events[0]?.seq ?? Infinity);
    while (oldest > 1 && Number.isFinite(oldest)) {
      const page = await this.save.olderEvents(oldest, HISTORY_PAGE);
      if (page.length === 0) return;
      yield page;
      oldest = page.at(-1)!.seq;
    }
  }

  /** The latest events of the story being played, oldest first: what the GM goes by. */
  recent(limit: number): GameEvent[] {
    const own = this.events.filter((event) => event.seq > this.bounds.since);
    return (this.isWhole ? [...this.bounds.before, ...own] : own).slice(-limit);
  }

  /** Whether everything since the story began, or was taken up again, is still in memory. */
  get isWhole(): boolean {
    return (this.events[0]?.seq ?? 1) <= this.bounds.since + 1;
  }

  /** The party came back to this story, and nothing has happened in it since. */
  get isTakenUp(): boolean {
    return this.bounds.before.length > 0 && this.lastSeq <= this.bounds.since;
  }

  /** The number of the newest event; 0 in an empty log. */
  get lastSeq(): number {
    return this.last;
  }

  /** From now on `recent` tells the story within these bounds. */
  follow(bounds: StoryBounds): void {
    this.bounds = bounds;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
