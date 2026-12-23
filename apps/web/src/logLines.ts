import type { CombatLogEvent, GameEvent } from '@dnd/shared';
import type { IconName } from './iconPaths.ts';

/** What a line of the fight tells, so that it can be known at a glance. */
export type LineKind = 'round' | 'hit' | 'miss' | 'critical' | 'damage' | 'heal' | 'magic' | 'condition' | 'success' | 'failure' | 'fall' | 'start' | 'end' | 'quiet';
export type Side = 'party' | 'enemy';
export interface Someone {
  name: string;
  side: Side;
}
export type LogLine = { kind: LineKind | null; text: string } | { turn: Someone };

type Entry = CombatLogEvent['events'][number];

export const LINE_ICONS: Readonly<Partial<Record<LineKind, IconName>>> = {
  hit: 'sword-brandish',
  miss: 'dodge',
  critical: 'sword-clash',
  damage: 'half-heart',
  heal: 'healing',
  magic: 'magic-swirl',
  condition: 'evil-eyes',
  success: 'round-shield',
  failure: 'round-shield',
  fall: 'death-skull',
  start: 'swords-emblem',
  end: 'trumpet-flag',
};

const KINDS: Partial<Record<Entry['type'], LineKind>> = {
  combat_start: 'start',
  combat_end: 'end',
  round_start: 'round',
  damage: 'damage',
  heal: 'heal',
  temp_hp: 'heal',
  stabilized: 'heal',
  spell: 'magic',
  feature: 'magic',
  item: 'magic',
  condition: 'condition',
  effect: 'condition',
  exhaustion: 'condition',
  down: 'fall',
  knocked_out: 'fall',
  death: 'fall',
};

function kindOf(entry: Entry): LineKind {
  if (entry.type === 'attack') return entry.critical ? 'critical' : entry.hit ? 'hit' : 'miss';
  if (entry.type === 'save' || entry.type === 'check') return entry.success ? 'success' : 'failure';
  if (entry.type === 'death_save') return entry.result === 'failure' || entry.result === 'dead' ? 'failure' : 'success';
  if (entry.type === 'concentration') return entry.kept ? 'success' : 'failure';
  return KINDS[entry.type] ?? 'quiet';
}

/** How many lines the server writes for an entry; goes with `describeCombatEvents` in the server's describe.ts. */
function linesOf(entry: Entry, next: Entry | undefined): number {
  if (entry.type === 'turn_start' || entry.type === 'turn_end') return 0;
  if (entry.type === 'round_start') return entry.round > 1 ? 1 : 0;
  if (entry.type === 'combat_end') return entry.spared ? 2 : 1;
  if (entry.type !== 'move' || entry.how === 'push' || entry.how === 'pull' || entry.how === 'teleport' || entry.from !== entry.to || !entry.at) return 1;
  return next && (next.type === 'move' || next.type === 'engage' || next.type === 'withdraw') && next.combatantId === entry.combatantId ? 0 : 1;
}

/** The lines of a piece of the fight, each with what it tells, and a heading where a turn begins. */
export function logLines({ events, lines }: CombatLogEvent, who: (id: string) => Someone | undefined): LogLine[] {
  const told: LogLine[] = [];
  let count = 0;
  events.forEach((entry, index) => {
    const own = linesOf(entry, events[index + 1]);
    for (const text of lines.slice(count, count + own)) told.push({ kind: kindOf(entry), text });
    count += own;
    const turn = entry.type === 'turn_start' ? who(entry.combatantId) : undefined;
    // Of one who does nothing there is nothing to head.
    if (turn && 'turn' in (told.at(-1) ?? {})) told.pop();
    if (turn) told.push({ turn });
  });
  // Words that cannot be told apart are still words.
  return count === lines.length ? told : lines.map((text) => ({ kind: null, text }));
}

/** Everyone who has fought at this table, by id. */
export function foughtAt(events: readonly GameEvent[]): Map<string, Someone> {
  const known = new Map<string, Someone>();
  for (const event of events) if (event.type === 'combat') for (const one of event.events) if (one.type === 'combat_start') for (const { id, name, side } of one.order) known.set(id, { name, side });
  return known;
}
