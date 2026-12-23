import { feetBetween, type CombatLogEvent, type CombatView, type GameEvent } from '@dnd/shared';
import { sideOf, type Square } from './contract.ts';
import { farBetween } from './way.ts';

/**
 * The server tells a whole round at once: here it is taken apart into what the players see one
 * after the other. Every beat shows the fight as it stands once the beat has happened.
 */

type Entry = CombatLogEvent['events'][number];
type Combatant = CombatView['combatants'][number];

/** One creature's way over the map. A fall happens where it stands. */
export interface Walk {
  id: string;
  how: 'walk' | 'teleport' | 'push' | 'pull' | 'fall';
  from?: Square;
  path: readonly Square[];
}

/** What stands over a creature for a moment: Hit Points it lost or got, or that it was missed. */
export interface Mark {
  id: string;
  kind: 'damage' | 'heal' | 'temp' | 'miss';
  amount: number;
  critical: boolean;
}

export interface Beat {
  key: string;
  ms: number;
  combat: CombatView;
  /** The last event of the log that has been told by now. */
  told: number;
  walk?: Walk;
  strike?: { from: string; to: string; kind: 'melee' | 'ranged' };
  marks: Mark[];
  /** The squares of an area that went off, with the kind of damage it did. */
  burst?: { cells: readonly Square[]; damage?: string };
}

/** Milliseconds: for a square of a walk, and for what there is to read. */
const STEP_MS = 230;
const TURN_MS = 500;
const HIT_MS = 1300;
const MISS_MS = 1000;
const BURST_MS = 1900;
/** A round of many creatures is hurried along, so that the players do not wait for it. */
const LONGEST_MS = 14000;

/** The squares a walk crosses; a leap over a gap crosses several at once. */
export const walked = (path: readonly Square[]): number => path.reduce((sum, square, index) => sum + (index ? Math.max(1, farBetween(path[index - 1]!, square)) : 1), 0);

/** How long a way takes, in steps of a walk: a shove is fast, a leap and a fall need a moment to be seen. */
const lengthOf = ({ how, path }: Walk): number => (how === 'teleport' ? 5 : how === 'fall' ? 4 : how === 'walk' ? walked(path) : path.length * 0.5 + 2);

const healthAt = (hp: number, max: number): Combatant['health'] => (hp <= 0 ? 'down' : hp >= max ? 'healthy' : hp * 2 > max ? 'wounded' : 'bloodied');

/** The fight after one thing has happened, as far as the event tells it; the server's own view follows in the end. */
function after(combat: CombatView, entry: Entry): CombatView {
  const change = (id: string, how: (one: Combatant) => Partial<Combatant>): CombatView => ({ ...combat, combatants: combat.combatants.map((one) => (one.id === id ? { ...one, ...how(one) } : one)) });
  switch (entry.type) {
    case 'turn_start': {
      const { options: _, ...rest } = combat;
      return { ...rest, round: entry.round, currentId: entry.combatantId };
    }
    case 'move': {
      const at = entry.at ?? entry.path?.at(-1);
      return at ? change(entry.combatantId, () => ({ at })) : combat;
    }
    case 'damage':
      return change(entry.targetId, ({ hp, hpMax, tempHp }) =>
        // Of an enemy the event does not tell the Hit Points.
        entry.hp === undefined || hp === undefined ? {} : { hp: entry.hp, health: healthAt(entry.hp, hpMax ?? entry.hp), ...(tempHp ? { tempHp: Math.max(0, tempHp - entry.tempHpLost) } : {}) },
      );
    case 'heal':
      return change(entry.targetId, ({ hp, hpMax }) => (entry.hp === undefined || hp === undefined ? {} : { hp: entry.hp, health: healthAt(entry.hp, hpMax ?? entry.hp) }));
    case 'temp_hp':
      return change(entry.targetId, ({ hp }) => (hp === undefined ? {} : { tempHp: entry.tempHp }));
    case 'condition':
      return change(entry.targetId, ({ conditions }) => ({ conditions: entry.added ? [...new Set([...conditions, entry.condition])] : conditions.filter((one) => one !== entry.condition) }));
    case 'down':
    case 'knocked_out':
      return change(entry.combatantId, () => ({ health: 'down' }));
    case 'death':
      return change(entry.combatantId, () => ({ health: 'dead' }));
    default:
      return combat;
  }
}

/** The distances from whoever's turn it is, which the server counts only for its own view. */
function measured(combat: CombatView): CombatView {
  const { board } = combat;
  const current = combat.combatants.find(({ id }) => id === combat.currentId);
  if (!board || !current?.at) return combat;
  const from = current.at;
  return { ...combat, combatants: combat.combatants.map((one) => (one.at ? { ...one, feet: feetBetween(board, from, sideOf(current), one.at, sideOf(one)) } : one)) };
}

type Part = Pick<Beat, 'walk' | 'strike' | 'burst'> & { marks: Mark[]; turn?: boolean };

const lasts = ({ walk, strike, burst, marks, turn }: Part): number =>
  walk
    ? Math.max(500, Math.min(2800, lengthOf(walk) * STEP_MS))
    : burst
      ? BURST_MS
      : marks.length > 0
        ? marks.every(({ kind }) => kind === 'miss') ? MISS_MS : HIT_MS
        : strike
          ? MISS_MS
          : turn
            ? TURN_MS
            : 0;

/** The beats of what has happened since `start`; empty when none of it can be seen on the map. */
export function beatsOf(events: readonly GameEvent[], start: CombatView): Beat[] {
  const beats: Beat[] = [];
  let combat = start;
  for (const event of events) {
    if (event.type !== 'combat') continue;
    let part: Part = { marks: [] };
    let count = 0;
    const close = () => {
      const { turn: _, ...shown } = part;
      const ms = lasts(part);
      if (ms > 0) beats.push({ key: `${event.seq}:${count++}`, ms, combat: measured(combat), told: event.seq - 1, ...shown });
      part = { marks: [] };
    };
    const mark = (id: string, kind: Mark['kind'], amount: number, critical = false) => {
      const same = part.marks.find((one) => one.id === id && one.kind === kind);
      if (same) same.amount += amount;
      else part.marks.push({ id, kind, amount, critical });
    };
    const standing = (id: string): Pick<Walk, 'from'> => {
      const at = combat.combatants.find((one) => one.id === id)?.at;
      return at ? { from: at } : {};
    };
    let critical = false;
    for (const entry of event.events) {
      const way = (entry.type === 'move' && entry.path && entry.path.length > 0) || entry.type === 'fall';
      if (way || entry.type === 'turn_start' || entry.type === 'attack' || entry.type === 'spell' || entry.type === 'feature' || entry.type === 'item') close();
      if (entry.type === 'turn_start') part.turn = true;
      else if (entry.type === 'attack') {
        part.strike = { from: entry.attackerId, to: entry.targetId, kind: entry.kind };
        critical = entry.critical;
        if (!entry.hit) mark(entry.targetId, 'miss', 0);
      } else if (entry.type === 'spell' || entry.type === 'feature') {
        critical = false;
        if (entry.area?.length) part.burst = { cells: entry.area };
      } else if (entry.type === 'damage') {
        mark(entry.targetId, 'damage', entry.amount, critical && part.strike?.to === entry.targetId);
        if (part.burst && !part.burst.damage && entry.parts[0]) part.burst.damage = entry.parts[0].type;
      } else if (entry.type === 'heal') mark(entry.targetId, 'heal', entry.amount);
      else if (entry.type === 'temp_hp') mark(entry.targetId, 'temp', entry.tempHp);
      else if (entry.type === 'move' && way) {
        part.walk = { id: entry.combatantId, how: entry.how, path: entry.path ?? [], ...standing(entry.combatantId) };
      } else if (entry.type === 'fall') part.walk = { id: entry.combatantId, how: 'fall', path: [], ...standing(entry.combatantId) };
      combat = after(combat, entry);
      // What follows a walk is not part of it.
      if (way) close();
    }
    close();
    // The words come with the last of what they tell.
    const last = beats.at(-1);
    if (last && last.key.startsWith(`${event.seq}:`)) last.told = event.seq;
  }
  // A turn in which nothing can be seen passes without a stop.
  const told = beats.filter((beat, index) => beat.walk || beat.strike || beat.burst || beat.marks.length > 0 || (index + 1 < beats.length && beats[index + 1]!.combat.currentId === beat.combat.currentId));
  const whole = told.reduce((sum, { ms }) => sum + ms, 0);
  return whole > LONGEST_MS ? told.map((beat) => ({ ...beat, ms: (beat.ms * LONGEST_MS) / whole })) : told;
}

/** The fight as it stood before these events, for one that begins with the enemies: the server shows it only once they are done. */
export function before(events: readonly GameEvent[], now: CombatView): CombatView {
  const { options: _, ...combat } = now;
  const back = new Map<string, Partial<Combatant>>();
  for (const event of events) {
    if (event.type !== 'combat') continue;
    for (const entry of event.events) {
      // The first time each is told of says where it was.
      if (entry.type === 'move' && entry.path?.[0] && !back.get(entry.combatantId)?.at) back.set(entry.combatantId, { ...back.get(entry.combatantId), at: entry.path[0] });
      if (entry.type === 'damage' && entry.hp !== undefined && back.get(entry.targetId)?.hp === undefined) {
        const hp = entry.hp + entry.amount - entry.tempHpLost;
        back.set(entry.targetId, { ...back.get(entry.targetId), hp, health: healthAt(hp, entry.hpMax ?? hp) });
      }
    }
  }
  return { ...combat, combatants: combat.combatants.map((one) => ({ ...one, ...back.get(one.id) })) };
}
