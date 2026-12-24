import { feetBetween, type CombatLogEvent, type CombatView, type GameEvent } from '@dnd/shared';
import { termName } from '../labels.ts';
import { AWAY, drawnAt, seated, spaceOf, type Square } from './contract.ts';
import type { Cry, Tale } from './voices.ts';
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
  how: 'walk' | 'teleport' | 'push' | 'pull' | 'fall' | 'mount' | 'dismount' | 'thrown' | 'swallowed' | 'disgorged';
  /** For one who gets on or off a mount this and the way are where its disc is drawn. */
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
  /** Who does it, and what it is called: a weapon, a spell, a feature, an item. */
  act?: { by: string; what: string };
  /** `magic`: it is a spell's attack. `damage` is known only of one that hit. */
  strike?: { from: string; to: string; kind: 'melee' | 'ranged'; hit: boolean; magic: boolean; damage?: string };
  /** A spell without an attack or an area: who cast it, on whom, and what it deals. */
  cast?: { from: string; to: readonly string[]; damage?: string };
  marks: Mark[];
  /** Who dies of it. */
  fallen?: string[];
  /** Called into the fight, and gone from it. */
  came?: { by: string; ids: string[] };
  left?: string[];
  /** The squares of an area that went off, with the kind of damage it did. */
  burst?: { cells: readonly Square[]; damage?: string };
  /** What enemies shout meanwhile. */
  cries?: Cry[];
}

/** Milliseconds: for a square of a walk, and for what there is to read. */
const STEP_MS = 260;
const TURN_MS = 900;
const HIT_MS = 1900;
const MISS_MS = 1500;
/** A shout by itself, when nothing else happens. */
const CRY_MS = 1700;
const BURST_MS = 2400;
/** One who is called in, or vanishes; as in battle.css. */
const COMES_MS = 1500;
/** When what was thrown or shot arrives, and when a blow lands, after the beat has begun; as in strikes.css. */
export const ARRIVES_MS = 380;
export const LANDS_MS = 200;
/** When one who dies of it falls to pieces; as in Shatter's styles. */
export const BREAKS_MS = 750;
/** A round of many creatures is hurried along, so that the players do not wait for it. */
const LONGEST_MS = 26000;

/** The squares a walk crosses; a leap over a gap crosses several at once. */
export const walked = (path: readonly Square[]): number => path.reduce((sum, square, index) => sum + (index ? Math.max(1, farBetween(path[index - 1]!, square)) : 1), 0);

/** From one disc to another, or off it again, in a small leap. */
export const LEAPS: ReadonlySet<Walk['how']> = new Set(['mount', 'dismount', 'thrown', 'swallowed', 'disgorged']);

/** How long a way takes, in steps of a walk: a shove is fast, a leap and a fall need a moment to be seen. */
const lengthOf = ({ how, path }: Walk): number => (how === 'teleport' ? 5 : how === 'fall' || LEAPS.has(how) ? 4 : how === 'walk' ? walked(path) : path.length * 0.5 + 2);

const healthAt = (hp: number, max: number): Combatant['health'] => (hp <= 0 ? 'down' : hp >= max ? 'healthy' : hp * 2 > max ? 'wounded' : 'bloodied');

const replaced = (combat: CombatView, id: string, how: (one: Combatant) => Combatant): CombatView => ({ ...combat, combatants: combat.combatants.map((one) => (one.id === id ? how(one) : one)) });

const effectsAfter = (effects: Combatant['effects'], one: Combatant['effects'][number], added: boolean): Combatant['effects'] => (added ? [...new Set([...effects, one])] : effects.filter((id) => id !== one));

/** Whoever is taken over fights for the other side. */
const across = (side: Combatant['side']): Combatant['side'] => (side === 'party' ? 'enemy' : 'party');

/** The fight after one thing has happened, as far as the event tells it; the server's own view follows in the end. */
function after(combat: CombatView, entry: Entry): CombatView {
  const change = (id: string, how: (one: Combatant) => Partial<Combatant>): CombatView => replaced(combat, id, (one) => ({ ...one, ...how(one) }));
  switch (entry.type) {
    case 'turn_start': {
      const { options: _, ...rest } = combat;
      return { ...rest, round: entry.round, currentId: entry.combatantId };
    }
    case 'move': {
      const at = entry.at ?? entry.path?.at(-1);
      // Where nobody can see it, the event does not tell where it goes: it is gone from the map.
      if (!at) return entry.how === 'walk' ? replaced(combat, entry.combatantId, ({ at: _, feet: __, ...one }) => ({ ...one, unseen: true })) : combat;
      // An enemy that is drawn as a shadow stays one.
      const moved = replaced(combat, entry.combatantId, ({ unseen, ...one }) => ({ ...one, at, ...(unseen && one.at ? { unseen } : {}) }));
      // Whoever sits on it, or in it, goes along.
      return { ...moved, combatants: moved.combatants.map((one) => (one.riding === entry.combatantId || one.inside === entry.combatantId ? { ...one, at } : one)) };
    }
    case 'mount': {
      const at = combat.combatants.find(({ id }) => id === entry.mountId)?.at;
      return change(entry.combatantId, () => ({ riding: entry.mountId, ...(at ? { at } : {}) }));
    }
    case 'dismount':
      return replaced(combat, entry.combatantId, ({ riding: _, ...one }) => ({ ...one, ...(entry.at ? { at: entry.at } : {}) }));
    case 'swallow': {
      const at = combat.combatants.find(({ id }) => id === entry.combatantId)?.at;
      return change(entry.targetId, () => ({ inside: entry.combatantId, ...(at ? { at } : {}) }));
    }
    case 'dominate': {
      const by = combat.combatants.find(({ id }) => id === entry.combatantId);
      return by ? change(entry.targetId, () => ({ side: by.side, swayedBy: by.id, masterId: by.id })) : combat;
    }
    case 'free':
      return replaced(combat, entry.combatantId, ({ swayedBy, masterId: _, ...one }) => ({ ...one, side: swayedBy ? across(one.side) : one.side }));
    case 'disgorge':
      return replaced(combat, entry.targetId, ({ inside: _, ...one }) => ({ ...one, ...(entry.at ? { at: entry.at } : {}) }));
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
    case 'effect':
      return change(entry.targetId, ({ effects }) => ({ effects: effectsAfter(effects, entry.effect, entry.added) }));
    case 'down':
    case 'knocked_out':
      return change(entry.combatantId, () => ({ health: 'down' }));
    case 'death':
      return change(entry.combatantId, () => ({ health: 'dead' }));
    default:
      return combat;
  }
}

/** The way of a disc that changes its place on or off another's. */
function leapOf(id: string, how: Walk['how'], from: CombatView, to: CombatView): Walk {
  const discIn = (view: CombatView) => seated(view.combatants).filter((one) => one.id === id).map(drawnAt);
  const [start] = discIn(from);
  return { id, how, ...(start ? { from: start } : {}), path: discIn(to) };
}

/** The distances from whoever's turn it is, which the server counts only for its own view. */
function measured(combat: CombatView): CombatView {
  const { board } = combat;
  const placed = seated(combat.combatants);
  const current = placed.find(({ id }) => id === combat.currentId);
  if (!board || !current) return combat;
  const feet = new Map(placed.map((one) => [one.id, feetBetween(board, current.at, spaceOf(current), one.at, spaceOf(one))]));
  return { ...combat, combatants: combat.combatants.map((one) => ({ ...one, ...(feet.has(one.id) ? { feet: feet.get(one.id)! } : {}) })) };
}

type Part = Pick<Beat, 'walk' | 'fallen' | 'act' | 'strike' | 'cast' | 'burst' | 'cries' | 'came' | 'left'> & { marks: Mark[]; turn?: boolean };

const lasts = ({ walk, strike, cast, burst, marks, fallen, cries, came, left, turn }: Part): number =>
  walk
    ? Math.max(600, Math.min(3200, lengthOf(walk) * STEP_MS))
    : burst
      ? BURST_MS
      : marks.length > 0
        ? marks.every(({ kind }) => kind === 'miss') ? MISS_MS : HIT_MS
        : fallen
          ? HIT_MS
        : strike || cast
          ? MISS_MS
        : came || left
          ? COMES_MS
          : cries
            ? CRY_MS
            : turn
              ? TURN_MS
              : 0;

/** The one who was called in, as the server's own view shows it, put back to where it stood when it came. */
function called(combat: CombatView, id: string, events: readonly GameEvent[], now: CombatView | null | undefined): CombatView {
  const one = now && !combat.combatants.some((other) => other.id === id) ? before(events, now).combatants.find((other) => other.id === id) : undefined;
  if (!one || !now) return combat;
  const inside = new Set([id, ...combat.order]);
  return { ...combat, combatants: [...combat.combatants, one], order: [...now.order.filter((other) => inside.has(other)), ...combat.order.filter((other) => !now.order.includes(other))] };
}

/** The square in the middle of an area. */
const middleOf = (cells: readonly Square[]): Square => {
  const mean = (of: (cell: Square) => number) => Math.floor(cells.reduce((sum, cell) => sum + of(cell) + 0.5, 0) / cells.length);
  return { x: mean(({ x }) => x), y: mean(({ y }) => y) };
};

const without = (combat: CombatView, gone: ReadonlySet<string>): CombatView =>
  gone.size === 0 ? combat : { ...combat, combatants: combat.combatants.filter(({ id }) => !gone.has(id)), order: combat.order.filter((id) => !gone.has(id)) };

/**
 * The beats of what has happened since `start`; empty when none of it can be seen on the map.
 * `now` is the fight after all of it: only that shows who was called in meanwhile.
 */
export function beatsOf(events: readonly GameEvent[], start: CombatView, tale?: Tale, now?: CombatView | null): Beat[] {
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
      // It is seen to go; after that it is no longer there.
      combat = away.reduce(after, without(combat, gone));
      gone.clear();
      away = [];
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
    /** Who is no longer in the fight once this beat is over: a creature that was called in leaves no body. */
    const gone = new Set<string>();
    /** Who leaves the map or comes back to it, once this beat is over: what sends it off is still seen to reach it. */
    let away: Entry[] = [];
    /** The spells that were cast: their attacks carry their names. */
    const spells = new Set<string>();
    for (const [index, entry] of event.events.entries()) {
      const way = (entry.type === 'move' && entry.path && entry.path.length > 0) || entry.type === 'fall' || entry.type === 'mount' || entry.type === 'dismount' || entry.type === 'swallow' || entry.type === 'disgorge';
      // A spell that attacks is seen in its attacks.
      if (entry.type === 'attack' && part.cast?.from === entry.attackerId && part.marks.length === 0) delete part.cast;
      // One who gets through a spell with a feature, or takes the edge off a hit, does not begin something new.
      const amid = entry.type === 'feature' && !entry.area?.length && Boolean(part.burst || part.cast || (part.strike && (entry.combatantId !== part.strike.from || (part.strike.hit && part.marks.length === 0))));
      if (amid) continue;
      // Whoever walks out of sight after a blow is still seen to strike it.
      const slips = entry.type === 'move' && !way && Boolean(part.strike || part.cast || part.burst);
      if (way || slips || entry.type === 'turn_start' || entry.type === 'attack' || entry.type === 'spell' || entry.type === 'feature' || entry.type === 'item') close();
      if (entry.type === 'turn_start') part.turn = true;
      else if (entry.type === 'attack') {
        part.strike = { from: entry.attackerId, to: entry.targetId, kind: entry.kind, hit: entry.hit, magic: spells.has(entry.attack) };
        part.act = { by: entry.attackerId, what: termName(entry.attack) };
        critical = entry.critical;
        if (!entry.hit) mark(entry.targetId, 'miss', 0);
      } else if (entry.type === 'spell' || entry.type === 'feature') {
        critical = false;
        if (entry.type === 'spell') spells.add(entry.name);
        part.act = entry.type === 'spell' ? { by: entry.casterId, what: entry.name } : { by: entry.combatantId, what: termName(entry.feature) };
        // The bead of Delayed Blast Fireball only flies there: its area goes off when the spell ends.
        const waits = entry.type === 'spell' && entry.spell === 'delayed-blast-fireball' && !entry.burst;
        if (entry.area?.length) part.burst = { cells: waits ? [middleOf(entry.area)] : entry.area };
        else if (entry.type === 'spell' && entry.targets.length > 0) part.cast = { from: entry.casterId, to: entry.targets };
      } else if (entry.type === 'item') part.act = { by: entry.combatantId, what: entry.name };
      else if (entry.type === 'damage') {
        mark(entry.targetId, 'damage', entry.amount, critical && part.strike?.to === entry.targetId);
        const shown = part.burst ?? part.strike ?? part.cast;
        if (shown && !shown.damage && entry.parts[0]) shown.damage = entry.parts[0].type;
      } else if (entry.type === 'death') {
        part.fallen = [...(part.fallen ?? []), entry.combatantId];
        if (combat.combatants.some(({ id, masterId, swayedBy }) => id === entry.combatantId && masterId && !swayedBy)) gone.add(entry.combatantId);
      } else if (entry.type === 'summon') {
        combat = called(combat, entry.creatureId, events, now);
        part.came = { by: entry.combatantId, ids: [...(part.came?.ids ?? []), entry.creatureId] };
      } else if (entry.type === 'vanish') {
        part.left = [...(part.left ?? []), entry.combatantId];
        gone.add(entry.combatantId);
      } else if (entry.type === 'heal' && entry.amount > 0) mark(entry.targetId, 'heal', entry.amount);
      else if (entry.type === 'temp_hp') mark(entry.targetId, 'temp', entry.tempHp);
      else if (entry.type === 'move' && way) {
        part.walk = { id: entry.combatantId, how: entry.how, path: entry.path ?? [], ...standing(entry.combatantId) };
      } else if (entry.type === 'fall') part.walk = { id: entry.combatantId, how: 'fall', path: [], ...standing(entry.combatantId) };
      else if (entry.type === 'mount' || entry.type === 'dismount') {
        part.walk = leapOf(entry.combatantId, entry.type === 'mount' ? 'mount' : entry.fell ? 'thrown' : 'dismount', combat, after(combat, entry));
      } else if (entry.type === 'swallow' || entry.type === 'disgorge') {
        part.walk = leapOf(entry.targetId, entry.type === 'swallow' ? 'swallowed' : 'disgorged', combat, after(combat, entry));
      }
      const cry = tale?.get(event.seq)?.cries.get(index);
      if (cry) part.cries = [...(part.cries ?? []), cry];
      if (entry.type === 'effect') away = AWAY.has(entry.effect) ? [...away, entry] : away;
      else combat = after(combat, entry);
      // What follows a walk is not part of it.
      if (way) close();
    }
    close();
    // The words come with the last of what they tell.
    const last = beats.at(-1);
    if (last && last.key.startsWith(`${event.seq}:`)) last.told = event.seq;
  }
  // A turn in which nothing can be seen passes without a stop. What an enemy does may come a moment after its turn has begun.
  const told = beats.filter((beat, index) => {
    if (beat.walk || beat.strike || beat.cast || beat.burst || beat.fallen || beat.cries || beat.came || beat.left || beat.marks.length > 0) return true;
    const { currentId, combatants } = beat.combat;
    const next = beats[index + 1];
    return next ? next.combat.currentId === currentId : combatants.some(({ id, side }) => id === currentId && side === 'enemy');
  });
  const whole = told.reduce((sum, { ms }) => sum + ms, 0);
  return whole > LONGEST_MS ? told.map((beat) => ({ ...beat, ms: (beat.ms * LONGEST_MS) / whole })) : told;
}

/** The fight as it stood before these events, for one that begins with the enemies: the server shows it only once they are done. */
export function before(events: readonly GameEvent[], now: CombatView): CombatView {
  const { options: _, ...combat } = now;
  const back = new Map<string, Partial<Combatant>>();
  const swallowed = new Set<string>();
  const taken = new Set<string>();
  const elsewhere = new Map<string, Extract<Entry, { type: 'effect' }>>();
  for (const event of events) {
    if (event.type !== 'combat') continue;
    for (const entry of event.events) {
      // The first time each is told of says where it was.
      if (entry.type === 'move' && entry.path?.[0] && !back.get(entry.combatantId)?.at) back.set(entry.combatantId, { ...back.get(entry.combatantId), at: entry.path[0] });
      if (entry.type === 'swallow') swallowed.add(entry.targetId);
      if (entry.type === 'dominate') taken.add(entry.targetId);
      if (entry.type === 'effect' && AWAY.has(entry.effect) && !elsewhere.has(entry.targetId)) elsewhere.set(entry.targetId, entry);
      if (entry.type === 'damage' && entry.hp !== undefined && back.get(entry.targetId)?.hp === undefined) {
        const hp = entry.hp + entry.amount - entry.tempHpLost;
        back.set(entry.targetId, { ...back.get(entry.targetId), hp, health: healthAt(hp, entry.hpMax ?? hp) });
      }
    }
  }
  return { ...combat, combatants: combat.combatants.map((one) => {
      const { inside, ...free } = one;
      const [then, { unseen, ...seen }] = [back.get(one.id), swallowed.has(one.id) ? free : one];
      if (taken.has(one.id) && seen.swayedBy) {
        seen.side = across(seen.side);
        delete seen.swayedBy;
        delete seen.masterId;
      }
      const gone = elsewhere.get(one.id);
      if (gone) seen.effects = effectsAfter(seen.effects, gone.effect, !gone.added);
      return { ...seen, ...(unseen && (one.at || !then?.at) ? { unseen } : {}), ...then };
    }) };
}
