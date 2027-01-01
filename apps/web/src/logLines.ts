import type { CombatantView, CombatLogEvent, CombatView, GameEvent } from '@dnd/shared';
import type { Told } from './battle/voices.ts';
import type { IconName } from './iconPaths.ts';

/** What a line of the fight tells, so that it can be known at a glance. */
export type LineKind = 'round' | 'hit' | 'miss' | 'critical' | 'damage' | 'heal' | 'magic' | 'condition' | 'success' | 'failure' | 'fall' | 'start' | 'end' | 'cry' | 'wait' | 'quiet';
export type Side = 'party' | 'enemy';
export interface Someone {
  name: string;
  side: CombatantView['side'];
  /** Of a monster: its SRD index. */
  ref?: string;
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
  cry: 'shouting',
  wait: 'hourglass',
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
  summon: 'magic',
  vanish: 'magic',
  condition: 'condition',
  effect: 'condition',
  exhaustion: 'condition',
  curse: 'condition',
  dominate: 'condition',
  free: 'success',
  swallow: 'condition',
  disgorge: 'success',
  uncurse: 'success',
  ready: 'wait',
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
  if (entry.type === 'combat_end') return 1 + (entry.spared ? 1 : 0) + (entry.swayed ? 1 : 0);
  if (entry.type !== 'move' || entry.how === 'push' || entry.how === 'pull' || entry.how === 'teleport' || entry.from !== entry.to || !entry.at) return 1;
  return next && (next.type === 'move' || next.type === 'engage' || next.type === 'withdraw') && next.combatantId === entry.combatantId ? 0 : 1;
}

/** What is shouted before the thing itself: the rest answers what has just happened. */
const FIRST: ReadonlySet<Entry['type']> = new Set(['attack', 'death']);

/** The lines of a piece of the fight, each with what it tells, what is shouted in between, and a heading where a turn begins. */
export function logLines({ events, lines }: CombatLogEvent, who: (id: string) => Someone | undefined, tale?: Told): LogLine[] {
  const told: LogLine[] = [];
  let count = 0;
  events.forEach((entry, index) => {
    const own = linesOf(entry, events[index + 1]);
    const cry = tale?.cries.get(index);
    const shout: LogLine[] = cry ? [{ kind: 'cry', text: `${who(cry.by)?.name ?? ''}: “${cry.text}”` }] : [];
    if (FIRST.has(entry.type)) told.push(...shout);
    const death = tale?.deaths.get(index);
    for (const text of lines.slice(count, count + own)) told.push({ kind: kindOf(entry), text: death ?? text });
    if (!FIRST.has(entry.type)) told.push(...shout);
    count += own;
    const turn = entry.type === 'turn_start' ? who(entry.combatantId) : undefined;
    // Of one who does nothing there is nothing to head.
    if (turn && 'turn' in (told.at(-1) ?? {})) told.pop();
    if (turn) told.push({ turn });
  });
  // Words that cannot be told apart are still words.
  return count === lines.length ? told : lines.map((text) => ({ kind: null, text }));
}

/** The server calls the monsters of a fight by their SRD index and a number: "goblin-warrior-2". */
const refOf = (id: string): string => id.replace(/-\d+$/, '');

/** Everyone who has fought at this table, by id. */
export function foughtAt(events: readonly GameEvent[], combat: CombatView | null = null): Map<string, Someone> {
  const known = new Map<string, Someone>();
  for (const event of events) if (event.type === 'combat') for (const one of event.events) if (one.type === 'combat_start') for (const { id, name, side } of one.order) known.set(id, side === 'enemy' ? { name, side, ref: refOf(id) } : { name, side });
  for (const { id, name, ref, ...one } of combat?.combatants ?? []) {
    // Whoever is taken over and fights for the others meanwhile is still told of as what it is.
    const side = known.get(id)?.side ?? one.side;
    known.set(id, side === 'enemy' ? { name, side, ref } : { name, side });
  }
  return known;
}
