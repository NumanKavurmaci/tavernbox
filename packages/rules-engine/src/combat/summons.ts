/**
 * Creatures that fight for another: what a spell calls, and the companions of
 * a character. Such a creature is a combatant like any other; this file is the
 * one way into the fight for it (`join`) and says whose it is (`controllerOf`).
 * The way out is `dismiss`, beside `kill` in core.ts.
 */
import { abilityModifier, type Ability, type AbilityScores } from '../abilities.ts';
import type { Character, CompanionKind, CompanionState, CompanionView } from '../character.ts';
import { COMPANIONS, COMPANION_IDS, type CompanionId, type ClassId } from '../classes.ts';
import type { Content, MonsterAttack, MonsterDef } from '../content.ts';
import { all, dismiss, hostile, isActive, sizeRank, spellSaveDc, type Ctx, levelAs } from './core.ts';
import type { Cell } from './grid.ts';
import { characterCombatant, monsterCombatant } from './setup.ts';
import { adjacent, arrive, placeOf, riderOf, within } from './space.ts';
import { spirit, type Summoner } from './spells/spirits.ts';
import type { Combatant, Encounter } from './types.ts';

/** How long a chain of masters is followed: nothing in the rules is deeper than a creature called by a called creature. */
const CHAIN = 4;

/** Whose player speaks for a creature: its own, or that of the master it follows in the end. */
export function controllerOf(enc: Encounter, c: Combatant): Combatant {
  let top = c;
  for (let step = 0; step < CHAIN; step++) {
    const master = top.masterId ? enc.combatants[top.masterId] : undefined;
    if (!master) break;
    top = master;
  }
  return top;
}

/** The creatures in the fight that follow this one. */
export const followersOf = (enc: Encounter, master: Combatant): Combatant[] => all(enc).filter((c) => c.masterId === master.id && !c.gone);

/** What a mount does with its action at its rider's word. */
export const MOUNT_ACTIONS = ['dash', 'disengage', 'dodge'] as const;

/**
 * The creatures a rider can get on now: those that follow it, at least one
 * size larger than it, within 5 feet, with nobody on them yet.
 */
export function mountsFor(enc: Encounter, rider: Combatant): Combatant[] {
  if (!rider.at || rider.riding) return [];
  return followersOf(enc, rider).filter((c) => isActive(c) && c.at !== undefined && sizeRank(c.size) > sizeRank(rider.size) && !c.riding && !riderOf(enc, c) && adjacent(enc, rider, c));
}

/**
 * How many more creatures this one may call under the table's limit. Those
 * its own Concentration holds do not count: a new casting sends them away.
 */
export function callRoom(enc: Encounter, master: Combatant): number {
  if (enc.controlLimit === undefined) return Infinity;
  return Math.max(0, enc.controlLimit - followersOf(enc, master).filter((c) => c.summoned?.concentrationOf !== master.id).length);
}

/** The same limit between fights, where the creatures a character keeps are the companions of its record. */
export const keepRoom = (enc: Encounter, master: Combatant): number => (enc.controlLimit === undefined ? Infinity : Math.max(0, enc.controlLimit - (master.companions ?? []).length));

export interface Joining {
  /** The square it appears nearest to; its master's when left out. */
  near?: Cell;
  /** What holds it in the fight, for a creature a spell called (`Combatant.summoned`). */
  held?: NonNullable<Combatant['summoned']>;
}

/**
 * Brings a creature into the fight for its master: on its side, on the free
 * square nearest to where it was called, and in the order right after its
 * master and those that master called before it, with its Initiative.
 */
export function join(ctx: Ctx, creature: Combatant, master: Combatant, joining: Joining = {}): Combatant {
  const { enc } = ctx;
  if (enc.combatants[creature.id]) throw new Error(`There is a "${creature.id}" in this fight already`);
  creature.side = master.side;
  creature.masterId = master.id;
  if (joining.held) creature.summoned = joining.held;
  // Nobody is paid for what a spell called.
  creature.xp = 0;
  enc.combatants[creature.id] = creature;
  arrive(enc, creature, master, joining.near);
  if (enc.order.includes(master.id)) {
    let place = enc.order.indexOf(master.id) + 1;
    while (enc.combatants[enc.order[place] ?? '']?.masterId === master.id) place += 1;
    enc.order = [...enc.order.slice(0, place), creature.id, ...enc.order.slice(place)];
    if (place <= enc.turnIndex) enc.turnIndex += 1;
    enc.initiative = { ...enc.initiative, [creature.id]: enc.initiative[master.id] ?? 0 };
  }
  ctx.events.push({ type: 'summon', combatantId: master.id, creatureId: creature.id });
  return creature;
}

/**
 * Calls the creature of a stat block into the fight for its master, under an
 * id of its own: the master's with the block's, numbered from the second on.
 */
export function summon(ctx: Ctx, master: Combatant, def: MonsterDef, joining: Joining & { name?: string } = {}): Combatant {
  const taken = (id: string): boolean => ctx.enc.combatants[id] !== undefined;
  const base = `${master.id}-${def.index}`;
  let id = base;
  for (let n = 2; taken(id); n += 1) id = `${base}-${n}`;
  const creature = monsterCombatant(def, { id, zone: placeOf(master), side: master.side, ...(joining.name ? { name: joining.name } : {}) });
  return join(ctx, creature, master, joining);
}

/* ------------------------------ companions ------------------------------ */

/** The Beasts a familiar can take the form of: those of Find Familiar that the rules data has a stat block for. */
export const FAMILIAR_FORMS = ['owl', 'bat', 'cat', 'frog', 'hawk', 'lizard', 'octopus', 'rat', 'raven', 'spider', 'weasel'] as const;
/** The spell whose stat block a steed has. */
export const STEED_SPELL = 'find-steed';

/** What a companion takes from its master when no casting says otherwise: the numbers of the master's own spells. */
export const summonerOf = (master: Combatant, classId?: ClassId): Summoner => ({ attack: spellSaveDc(master, classId) - 8, dc: spellSaveDc(master, classId), proficiency: master.proficiencyBonus, level: classId ? levelAs(master, classId) : master.level });

const SCORES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const satisfies readonly Ability[];

/**
 * The stat block of a Beast Master's Primal Companion. Its Armor Class and its
 * Beast's Strike take the Ranger's Wisdom modifier, its attack roll is the
 * Ranger's spell attack, its Hit Points grow with the Ranger's level, and
 * Primal Bond adds the Ranger's Proficiency Bonus to its saving throws.
 * The Beast of the Land's Charge and the Beast of the Sea's hold ride on the hit.
 */
function primalBeast(form: string, by: Summoner): MonsterDef | undefined {
  if (!(COMPANION_IDS as readonly string[]).includes(form)) return undefined;
  const beast = COMPANIONS[form as CompanionId];
  const wis = by.attack - by.proficiency;
  const abilities = Object.fromEntries(SCORES.map((ability, at) => [ability, beast.abilities[at]!])) as unknown as AbilityScores;
  const type = beast.types[0]!;
  const strike: MonsterAttack = {
    name: "Beast's Strike",
    kind: 'melee',
    attackBonus: by.attack,
    damage: [{ dice: `${beast.dice}+${beast.bonus + wis}`, type }],
    types: beast.types,
    ...(form === 'land' ? { conditional: [{ when: 'charge' as const, damage: { dice: '1d6', type } }], effects: [{ charge: true, maxSize: 'large' as const, conditions: [{ id: 'prone' as const }] }] } : {}),
    ...(form === 'sea' ? { effects: [{ conditions: [{ id: 'grappled' as const, escapeDc: by.dc }] }] } : {}),
  };
  return {
    index: `beast-of-the-${form}`,
    name: beast.name,
    size: beast.size,
    type: 'beast',
    armorClass: 13 + wis,
    hitPoints: beast.hp * (1 + (by.level ?? 1)),
    hitDice: '',
    speed: beast.speed,
    ...(beast.fly ? { fly: beast.fly } : {}),
    ...(beast.swim ? { swim: beast.swim } : {}),
    abilities,
    proficiencyBonus: by.proficiency,
    savingThrows: Object.fromEntries(SCORES.map((ability) => [ability, abilityModifier(abilities[ability]) + by.proficiency])),
    skills: {},
    resistances: [],
    vulnerabilities: [],
    immunities: [],
    conditionImmunities: [],
    challengeRating: 0,
    xp: 0,
    senses: { darkvision: 60 },
    attacks: [strike],
    ...(beast.flies ? { passives: { flyby: true } } : {}),
  };
}

/**
 * The stat block of a companion. A familiar is the Beast whose form it has,
 * from the rules data, and a spirit for all that: it cannot attack. A steed is
 * the creature of its spell's own block.
 */
export function companionDef(kept: CompanionState, by: Summoner, content: Content): MonsterDef | undefined {
  if (kept.kind === 'steed') return spirit(STEED_SPELL, kept.form, kept.level ?? 2, by);
  if (kept.kind === 'primal') return primalBeast(kept.form, by);
  // A corpse a spell raised is the monster it became, as the rules data has it.
  if (kept.kind === 'undead') return content.monster(kept.form);
  return familiarDef(kept.form, content);
}

/** The stat block of a familiar in this form: the Beast's own, as a spirit that makes no attack. */
export function familiarDef(form: string, content: Content): MonsterDef | undefined {
  const beast = content.monster(form);
  if (!beast) return undefined;
  const { multiattack: _none, ...rest } = beast;
  return { ...rest, type: 'fey', attacks: [], xp: 0 };
}

/** The creature in the fight that is this companion of its master. */
export const companionOf = (enc: Encounter, master: Combatant, kind: CompanionKind): Combatant | undefined =>
  followersOf(enc, master).find((c) => c.companion === kind);

/** How far from its master a familiar can be and still deliver the touch of a spell. */
const FAMILIAR_TOUCH_FEET = 100;

/**
 * The familiar that carries its master's touch to a creature: one within 100
 * feet of its master and 5 of the creature, with its Reaction still to give.
 * Only a touch a friend is glad of: an attack is the caster's own to make.
 */
export function touchBearer(enc: Encounter, caster: Combatant, target: Combatant): Combatant | undefined {
  if (hostile(caster, target)) return undefined;
  const familiar = companionOf(enc, caster, 'familiar');
  return familiar && isActive(familiar) && !familiar.reactionUsed && within(enc, familiar, caster, FAMILIAR_TOUCH_FEET) && within(enc, target, familiar, 5) ? familiar : undefined;
}

/**
 * Makes a creature the companion its master's record keeps from now on, in
 * the place of the one of its kind the master had: that one leaves the fight.
 * Without a creature only the record changes, as it does outside a fight.
 */
export function keep(ctx: Ctx, master: Combatant, kept: CompanionState, body?: Combatant): void {
  const before = companionOf(ctx.enc, master, kept.kind);
  if (before && before !== body) dismiss(ctx, before);
  if (body) {
    body.companion = kept.kind;
    body.summoned ??= {};
  }
  master.companions = [...(master.companions ?? []).filter((other) => other.kind !== kept.kind), kept];
}

/**
 * Puts so many undead of one form into their master's record, as a spell
 * raised them: there until the master's next Long Rest, or `forGood` (the
 * Zombie of Finger of Death). Returns how many the table's limit left room
 * for.
 */
export function raise(ctx: Ctx, master: Combatant, form: string, count: number, forGood = false): number {
  const mine = master.companions ?? [];
  const room = Math.min(count, keepRoom(ctx.enc, master));
  const last = Math.max(0, ...mine.map((kept) => kept.nth ?? 0));
  master.companions = [...mine, ...Array.from({ length: room }, (_, at) => ({ kind: 'undead' as const, form, nth: last + at + 1, ...(forGood ? {} : { untilRest: true as const }) }))];
  return room;
}

/** The undead of these forms a character keeps: those one spell raised. */
export const raisedBy = (master: Combatant, forms: readonly string[]): CompanionState[] => (master.companions ?? []).filter((kept) => kept.kind === 'undead' && forms.includes(kept.form));

/** The spell is cast again to keep control: up to so many of its undead stay through the next Long Rest. Returns how many. */
export function renew(master: Combatant, forms: readonly string[], count: number): number {
  const due = raisedBy(master, forms).filter((kept) => !kept.renewed).slice(0, count);
  master.companions = (master.companions ?? []).map((kept) => (due.includes(kept) ? { ...kept, renewed: true as const } : kept));
  return due.length;
}

/**
 * A character's companions with the stat block of each, and the id and the
 * name its body has in a fight: numbered from the second of a kind on.
 */
function attended(master: Combatant, content: Content): Array<{ kept: CompanionState; def: MonsterDef; id: string; name: string }> {
  const seen = new Map<string, number>();
  return (master.companions ?? []).flatMap((kept) => {
    const def = companionDef(kept, summonerOf(master, kept.kind === 'primal' ? 'ranger' : kept.kind === 'steed' ? 'paladin' : undefined), content);
    if (!def) return [];
    const n = (seen.get(def.index) ?? 0) + 1;
    seen.set(def.index, n);
    return [{ kept, def, id: `${master.id}-${def.index}${n > 1 ? `-${n}` : ''}`, name: kept.name ?? (n > 1 ? `${def.name} ${n}` : def.name) }];
  });
}

/**
 * The companions a character brings into a fight, as creatures that follow
 * it: on its side, with the Hit Points its record says they have left.
 * `startEncounter` gives them their place in the order, right after it.
 */
export function companionBodies(master: Combatant, content: Content): Combatant[] {
  return attended(master, content).flatMap(({ kept, def, id, name }) => {
    // One that died stays out until a rest brings it back.
    if (kept.hp === 0) return [];
    const body = monsterCombatant(def, { id, name, zone: placeOf(master), side: master.side });
    // Nobody is paid for a creature of the party's own.
    return [{ ...body, masterId: master.id, companion: kept.kind, ...(kept.nth !== undefined ? { nth: kept.nth } : {}), summoned: {}, xp: 0, hp: Math.min(kept.hp ?? body.hpMax, body.hpMax) }];
  });
}

/** The companions of a character as its sheet shows them. */
export function companionViews(character: Character, content: Content): CompanionView[] {
  const master = characterCombatant(character, content, 'here');
  return attended(master, content).map(({ kept, def, name }) => ({ ...kept, name, hp: Math.min(kept.hp ?? def.hitPoints, def.hitPoints), hpMax: def.hitPoints }));
}
