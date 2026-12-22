import { GameEventSchema, type GameEvent, type NewGameEvent } from '@dnd/shared';
import type { PartySave } from './party-save.ts';

type Listener = (event: GameEvent) => void;

/** How many events stay in memory: more than the GM or a joining player is ever shown. */
export const EVENTS_KEPT = 500;

/** The single place game events are written. Subscribers get each event after it is handed to the save. */
export class EventLog {
  private readonly listeners = new Set<Listener>();
  private readonly events: GameEvent[];

  constructor(private readonly save: PartySave) {
    this.events = [...save.loaded.events];
  }

  append(event: NewGameEvent): GameEvent {
    const at = new Date().toISOString();
    const seq = (this.events.at(-1)?.seq ?? 0) + 1;
    const stored = GameEventSchema.parse({ ...event, seq, at });
    const { type, ...payload } = event;
    this.save.write('INSERT INTO party_events (party_id, seq, at, type, payload) VALUES (?, ?, ?, ?, ?)', [
      this.save.partyId,
      seq,
      at,
      type,
      JSON.stringify(payload),
    ]);
    this.events.push(stored);
    if (this.events.length > EVENTS_KEPT) this.events.shift();
    for (const listener of this.listeners) listener(stored);
    return stored;
  }

  /** The latest events, oldest first. At most `EVENTS_KEPT`. */
  recent(limit: number): GameEvent[] {
    return this.events.slice(-limit);
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
