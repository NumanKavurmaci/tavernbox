import { isDeepStrictEqual } from 'node:util';
import {
  RuleError,
  applyCommand,
  characterCombatant,
  engagePair,
  footprint,
  neighbours,
  put,
  currentId,
  fixedRng,
  monsterCombatant,
  startEncounter,
  turnOptions,
  type AutoReaction,
  type Board,
  type Character,
  type CombatCommand,
  type CombatEvent,
  type Combatant,
  type Encounter,
  type Rng,
} from '@dnd/rules-engine';
import { CombatCommandSchema } from '@dnd/shared';
import { content, hero, type HeroId } from '../heroes.ts';

/**
 * Helpers for the rules tests. They run the engine against the real SRD data,
 * which is why they live in the server package: it is the one place that
 * depends on both the engine and the data.
 */
export * from '../heroes.ts';

/** Dice that must not be rolled: for commands that are pure bookkeeping. */
export const noDice: Rng = fixedRng([]);

export function monster(index: string, id: string, zone: string): Combatant {
  const def = content.monster(index);
  if (!def) throw new Error(`No monster "${index}" in the SRD data`);
  return monsterCombatant(def, { id, zone });
}

export const ZONES = [
  { id: 'near', name: 'Near' },
  { id: 'far', name: 'Far' },
];

/** Open, level ground, 20 squares by 16: "near" is its left side, "far" its right. */
export function plain(): Board {
  const open = Array.from({ length: 16 }, () => '.'.repeat(20));
  return {
    width: 20,
    height: 16,
    theme: 'grass',
    ground: open,
    height5: open.map((row) => row.replace(/./g, '0')),
    regions: [
      { id: 'near', name: 'Near', x: 0, y: 0, w: 9, h: 16 },
      { id: 'far', name: 'Far', x: 9, y: 0, w: 11, h: 16 },
    ],
  };
}

/**
 * Where the creatures of a test fight stand when the test does not say: the
 * party "near" two abreast at x = 2 and 3, all within 5 feet of one another,
 * and its enemies there in a column at x = 5, a square off: one step from a
 * melee. Whoever is "far" stands 45 feet from that front rank, enemies at
 * x = 12 and party members at x = 10.
 */
export function drawnUp(combatants: Combatant[]): Combatant[] {
  const ranks = [[3, 6], [3, 7], [2, 6], [2, 7], [3, 5], [2, 5], [3, 8], [2, 8]] as const;
  let abreast = 0;
  const columns: Record<string, number> = {};
  return combatants.map((c) => {
    if (c.at) return c;
    if (c.side === 'party' && c.zone === 'near') {
      const [x, y] = ranks[abreast++]!;
      return { ...c, at: { x, y } };
    }
    const x = c.side === 'party' ? 10 : c.zone === 'near' ? 5 : 12;
    const y = columns[x] ?? 6;
    columns[x] = y + footprint(c.size);
    return { ...c, at: { x, y } };
  });
}

/**
 * Starts a fight on open ground. The first combatant listed acts first: it
 * rolls a 20 for Initiative and everyone else rolls a 1.
 */
export function arena(combatants: Combatant[], options: { canHide?: boolean; underwater?: boolean } = {}): Encounter {
  const faces = combatants.map((_, index) => (index === 0 ? 20 : 1));
  // Halfling Luck rerolls a 1, so give each of those a second face.
  const padded = [...faces, ...combatants.map(() => 1)];
  return startEncounter({ zones: ZONES, combatants: drawnUp(combatants), board: plain(), ...options }, fixedRng(padded)).encounter;
}

/** Sets a creature of the fight down on another square: its top left one. */
export function stand(enc: Encounter, id: string, x: number, y: number): void {
  put(enc, enc.combatants[id]!, { x, y });
}

/** The ids of the enemies within 5 feet of a creature: those it is in melee with. */
export const melee = (enc: Encounter, id: string): string[] =>
  neighbours(enc, enc.combatants[id]!)
    .filter((c) => c.side !== enc.combatants[id]!.side)
    .map((c) => c.id);

export const pc = (character: Character, zone = 'near'): Combatant => characterCombatant(character, content, zone);

/** A character fighting for the other side, for tests that need an enemy spellcaster. */
export const foe = (character: Character, zone = 'far'): Combatant => characterCombatant(character, content, zone, 'enemy');

/**
 * Dice for tests that care about the d20s only: they come up in the given
 * order, and every other die shows `other` (or its highest face, if that is lower).
 */
export function d20s(faces: readonly number[], other = 1): Rng {
  let index = 0;
  return {
    die(sides) {
      if (sides !== 20) return Math.min(other, sides);
      const face = faces[index++];
      if (face === undefined) throw new Error('d20s ran out of faces');
      return face;
    },
  };
}

export interface Step {
  encounter: Encounter;
  events: CombatEvent[];
}

/** Applies a command with exactly the given dice faces, or with the given dice. */
export function act(encounter: Encounter, command: CombatCommand, faces: readonly number[] | Rng = []): Step {
  reaches(command);
  return applyCommand(encounter, command, 'die' in faces ? faces : fixedRng(faces));
}

/**
 * A command a screen sends passes the protocol's schema on its way to the
 * rules, and the schema drops whatever field it does not name. So every
 * command a test plays is held against it: what the schema lets through has
 * to arrive whole.
 */
export function reaches(command: CombatCommand): void {
  const sent = CombatCommandSchema.safeParse(command);
  if (sent.success && !isDeepStrictEqual(sent.data, JSON.parse(JSON.stringify(command)))) {
    throw new Error(`The protocol drops part of this command: ${JSON.stringify(command)} arrives as ${JSON.stringify(sent.data)}`);
  }
}

/** Ends turns, without dice, until it is the given combatant's turn. */
export function turnOf(encounter: Encounter, id: string): Encounter {
  let enc = encounter;
  for (let guard = 0; guard < 50 && currentId(enc) !== id; guard += 1) {
    enc = applyCommand(enc, { type: 'end_turn', actorId: currentId(enc)! }, noDice).encounter;
  }
  if (currentId(enc) !== id) throw new Error(`It never became ${id}'s turn`);
  return enc;
}

export function eventsOf<T extends CombatEvent['type']>(events: readonly CombatEvent[], type: T): Array<Extract<CombatEvent, { type: T }>> {
  return events.filter((event): event is Extract<CombatEvent, { type: T }> => event.type === type);
}

/* ------------------------------------------------------------------ */
/* Short hands the feature tests share                                */
/* ------------------------------------------------------------------ */

export const code = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof RuleError) return error.code;
    throw error;
  }
  return 'no error';
};
export const ids = (list: ReadonlyArray<{ id: string }>): string[] => list.map((entry) => entry.id);
export const parts = (step: Step, n = 0): string[] => eventsOf(step.events, 'damage')[n]!.parts.map((part) => `${part.label} ${part.dice} ${part.type}`);
export const used = (step: Step): string[] => eventsOf(step.events, 'feature').map((event) => event.feature);
export const use = (actorId: string, feature: Extract<CombatCommand, { type: 'feature' }>['feature'], extra: Partial<Extract<CombatCommand, { type: 'feature' }>> = {}): CombatCommand => ({
  type: 'feature',
  actorId,
  feature,
  ...extra,
});
export const hit = (actorId: string, targetId: string, weapon: string, extra: Partial<Extract<CombatCommand, { type: 'attack' }>> = {}): CombatCommand => ({
  type: 'attack',
  actorId,
  targetId,
  weapon,
  ...extra,
});
export const featuresOf = (enc: Encounter, id: string): string[] => turnOptions(enc, id).features.map((feature) => feature.feature);
/** A fight the hero opens, against ogres next to it and whoever else is named. */
export const pit = (id: HeroId, level: number, others: HeroId[] = [], ogres = 2): Encounter =>
  arena([pc(hero(id, level)), ...others.map((other) => pc(hero(other, level))), ...Array.from({ length: ogres }, (_, n) => monster('ogre', `o${n + 1}`, 'near'))]);
export const swing = (enc: Encounter, attackerId: string, targetId: string): CombatCommand => hit(attackerId, targetId, enc.combatants[attackerId]!.attacks![0]!.name);
export const cast = (actorId: string, spell: string, extra: Partial<Extract<CombatCommand, { type: 'cast' }>> = {}): CombatCommand => ({ type: 'cast', actorId, spell, ...extra });
export const saveOf = (step: Step, n = 0) => eventsOf(step.events, 'save')[n]!;
/** The same fight with two creatures already in melee. */
export const engaged = (enc: Encounter, a: string, b: string): Encounter => {
  const next = structuredClone(enc);
  engagePair(next, next.combatants[a]!, next.combatants[b]!);
  return next;
};
export const without = (enc: Encounter, id: string, reaction: AutoReaction): Encounter => {
  const next = structuredClone(enc);
  next.combatants[id]!.settings = { ...next.combatants[id]!.settings!, reactions: { [reaction]: false } };
  return next;
};
