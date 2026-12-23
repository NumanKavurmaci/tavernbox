import { ABILITIES, ABILITY_NAMES, abilityModifier, type AbilityScores } from '../abilities.ts';
import {
  afflict,
  feltConditions,
  relieve,
  armorClass,
  characterModifiers,
  sheetOf,
  hitPointMaximum,
  remainingResources,
  usesMax,
  remainingSlots,
  walkingSpeed,
  type Character,
  type CharacterSheet,
  type CharacterView,
  type KnownSpell,
  type LongEffect,
  PSYCHIC_BLADE,
} from '../character.ts';
import { armorOf, carriedWeapons } from '../gear.ts';
import { SENSES, dealsDamage, lastsLong, spellDice, type Content, type MonsterAction, type MonsterDef, type MonsterLegendary, type MonsterSpellcasting, type Senses, type SpellDice } from '../content.ts';
import { combineRollModes, rollD20 } from '../d20.ts';
import { edgesFor, partsFor, totalOf, type D20Kind } from '../modifiers.ts';
import type { Decisions } from '../decisions.ts';
import { rollDice } from '../dice.ts';
import { bestLight, itemUse } from '../items.ts';
import { title } from '../names.ts';
import type { Rng } from '../rng.ts';
import { beginTurn, freshTurn } from './commands.ts';
import { cellsOf, footprint, formation, type Board } from './grid.ts';
import { put } from './space.ts';
import { modsOf } from './bonuses.ts';
import { LEGENDARY_ACTIONS, heal, innateKey, playersRoll, testOf, type Ctx } from './core.ts';
import { carriedLight, itemFits, itemTargets } from './items.ts';
import { senseFeet } from './sight.ts';
import { outsideCasts, powerOptions, storeOptions } from './options.ts';
import { specialKey } from './monsters.ts';
import { SUPPORTED_SPELLS } from './spells/index.ts';
import type { BeastForm, Combatant, CommandResult, Encounter, Light, Shape, Side, Zone } from './types.ts';

/** Builds the combat copy of a character: everything a fight reads, with no link back to the record. */
export function characterCombatant(character: Character, content: Content, zone: string, side: Side = 'party'): Combatant {
  const sheet = sheetOf(character, content);
  const mods = characterModifiers(character, content);
  const weapons = carriedWeapons(character, content);
  // A pact weapon is conjured when it is needed, carried or not.
  const pact = sheet.pactWeapon ? content.weapon(sheet.pactWeapon) : undefined;
  if (pact && !weapons.some((carried) => carried.def.index === pact.index)) weapons.push({ def: pact, count: 1 });
  if (sheet.features.includes('psychic-blades')) weapons.push({ def: PSYCHIC_BLADE, count: 2 });
  const forms = sheet.wildShapeForms.flatMap((index) => {
    const def = content.monster(index);
    return def ? [beastForm(def)] : [];
  });
  const down = character.hp <= 0 && !character.dead;
  const lamp = bestLight(character.inventory.filter((item) => item.count > 0).map((item) => item.index));
  const combatant: Combatant = {
    id: character.id,
    name: sheet.name,
    side,
    kind: 'character',
    ref: character.id,
    size: sheet.size,
    creatureType: 'humanoid',
    level: sheet.level,
    proficiencyBonus: sheet.proficiencyBonus,
    abilities: { ...sheet.abilities },
    saveBonuses: { ...sheet.savingThrows },
    ac: armorClass(sheet, character.equipped, content),
    armored: character.equipped.armor !== undefined,
    heavyArmor: character.equipped.armor !== undefined && armorOf(character.equipped.armor, content)?.category === 'heavy',
    hitDice: Math.max(0, sheet.level - character.hitDiceSpent),
    hp: Math.max(0, character.hp),
    ...(character.exhaustion ? { exhaustion: character.exhaustion } : {}),
    hpMax: hitPointMaximum(sheet, character.longEffects),
    tempHp: character.tempHp,
    speed: walkingSpeed(sheet, character.equipped, content, mods),
    initiativeBonus: sheet.initiativeBonus,
    resistances: [...sheet.resistances],
    vulnerabilities: [],
    immunities: [...(sheet.immunities ?? [])],
    conditionImmunities: [...sheet.conditionImmunities],
    ...(sheet.swims ? { swims: true } : {}),
    zone,
    conditions: [
      ...(down ? [{ id: 'unconscious' as const, source: 'dying' }, { id: 'prone' as const, source: 'dying' }] : []),
      // What the character brings along, such as Poisoned from a trap: it is still there after the fight.
      ...feltConditions(character).map(({ id, source, ends, latent: _latent, wakes, ...carried }) => ({ id, source, lasting: ends, ...(wakes ? { endsOnDamage: true } : {}), ...carried })),
    ],
    // A poison that waits for midnight: it does nothing in the fight, and a cure in the fight still undoes it.
    ...(character.conditions?.some((condition) => condition.latent) ? { dormant: character.conditions.filter((condition) => condition.latent) } : {}),
    effects: character.longEffects.map((effect) =>
      'hpBonus' in effect ? { id: effect.id, value: effect.hpBonus } : effect.id === 'inspired' ? { id: effect.id, value: effect.die } : { id: effect.id },
    ),
    turn: undefined as never,
    reactionUsed: false,
    deathSaves: { ...character.deathSaves },
    dead: character.dead,
    // A character who arrives at 0 Hit Points was stabilized before the fight.
    stable: down,
    xp: 0,
    sheet,
    weapons,
    hasShield: character.equipped.shield,
    slots: remainingSlots(sheet, character.slotsUsed),
    resources: remainingResources(sheet, character.resourcesUsed),
    settings: { ...character.settings },
    // A character saved before Heroic Inspiration was counted has true or false here.
    heroicInspiration: Number(character.heroicInspiration),
    ...(character.portent?.length ? { portent: [...character.portent] } : {}),
    ...(character.stored && Object.keys(character.stored).length > 0 ? { stored: structuredClone(character.stored) } : {}),
    gp: character.gp,
    gear: character.inventory.filter((item) => item.count > 0).map((item) => item.index),
    items: Object.fromEntries(character.inventory.filter((item) => item.count > 0 && itemUse(item.index)).map((item) => [item.index, item.count])),
    // What its weapons shoot. A bow with no arrows in the pack has nothing here, and cannot be shot.
    ammo: Object.fromEntries(character.inventory.filter((item) => item.count > 0 && weapons.some((carried) => carried.def.ammunition === item.index)).map((item) => [item.index, item.count])),
    ...(sheet.features.includes('divine-intervention') ? { divineSpells: divineSpells(sheet, content) } : {}),
    ...(sheet.spells.length + (sheet.gearSpells?.length ?? 0) > 0 ? { spellDice: diceOf(sheet, content) } : {}),
    ...(forms.length > 0 ? { forms } : {}),
    ...([...sheet.spells, ...(sheet.gearSpells ?? [])].some((known) => known.index === 'polymorph') ? { shapes: shapesOf(content) } : {}),
    ...(sheet.darkvision > 0 ? { senses: { darkvision: sheet.darkvision } } : {}),
    ...(lamp ? { lamp } : {}),
    ...(Object.keys(mods).length > 0 ? { mods } : {}),
  };
  combatant.turn = freshTurn(combatant);
  return combatant;
}

/** Divine Intervention: every Cleric spell of level 1 to 5 the engine has mechanics for, except Reactions. */
/** What the rule data says the character's spells roll. */
function diceOf(sheet: CharacterSheet, content: Content): Record<string, SpellDice> {
  return Object.fromEntries(
    [...sheet.spells, ...(sheet.gearSpells ?? [])].flatMap((known): Array<[string, SpellDice]> => {
      const dice = spellDice(content.spell(known.index));
      return dice ? [[known.index, dice]] : [];
    }),
  );
}

function divineSpells(sheet: CharacterSheet, content: Content): KnownSpell[] {
  const ability = sheet.spellcasting?.ability ?? 'wis';
  // By level, then by name: the order is the list's own, whatever order the engine keeps its spells in.
  return [...SUPPORTED_SPELLS].sort().flatMap((index): KnownSpell[] => {
    const info = content.spell(index);
    if (!info || !info.classes.includes('cleric') || info.level < 1 || info.level > 5 || info.castingTime === 'reaction') return [];
    return [
      {
        index,
        name: info.name,
        level: info.level,
        ability,
        source: 'class',
        school: info.school,
        castingTime: info.castingTime,
        concentration: info.concentration,
        ritual: info.ritual,
        ...(lastsLong(info.duration) ? { lasts: true as const } : {}),
        ...(dealsDamage(info) ? { harms: true as const } : {}),
      },
    ];
  }).sort((a, b) => a.level - b.level);
}

/** Total saving throw bonuses of a stat block. */
function monsterSaves(def: MonsterDef): AbilityScores {
  const saves = {} as AbilityScores;
  for (const ability of ABILITIES) saves[ability] = def.savingThrows[ability] ?? abilityModifier(def.abilities[ability]);
  return saves;
}

/** A creature that walks this slowly or slower lives in the water: it gets about by its Swim Speed. */
const BARELY_WALKS = 10;

/**
 * How a stat block gets about on the battle map. A flyer moves by its Fly
 * Speed over ground, water and drops alike. A swimmer is not slowed by
 * ground that slows others, and one that barely walks moves by its Swim
 * Speed wherever it is, so that a shark is not stranded in its own fight.
 */
export function gaitOf(def: Pick<MonsterDef, 'speed' | 'fly' | 'swim'>): Pick<Combatant, 'speed' | 'flies' | 'swims'> {
  const flies = (def.fly ?? 0) > 0;
  const swims = (def.swim ?? 0) > 0;
  const speed = Math.max(def.speed, def.fly ?? 0, swims && def.speed <= BARELY_WALKS ? def.swim! : 0);
  return { speed, ...(flies ? { flies } : {}), ...(swims ? { swims } : {}) };
}

/** What Wild Shape takes from a Beast's stat block. */
function beastForm(def: MonsterDef): BeastForm {
  return {
    index: def.index,
    name: def.name,
    size: def.size,
    armorClass: def.armorClass,
    ...gaitOf(def),
    abilities: { str: def.abilities.str, dex: def.abilities.dex, con: def.abilities.con },
    saves: monsterSaves(def),
    skills: { ...def.skills },
    attacks: def.attacks.map((attack) => ({ ...attack, damage: attack.damage.map((roll) => ({ ...roll })) })),
    ...(def.multiattack ? { multiattack: def.multiattack.map((entry) => ({ ...entry, options: [...entry.options] })) } : {}),
  };
}

/**
 * The Beasts Polymorph offers, from the weakest to the strongest: one for
 * each Challenge Rating a creature of the game's levels can be turned into,
 * the one with the most Hit Points that is not a swimmer.
 */
export const POLYMORPH_BEASTS = ['rat', 'wolf', 'black-bear', 'giant-hyena', 'saber-toothed-tiger', 'giant-scorpion', 'hippopotamus', 'triceratops', 'mammoth', 'giant-ape', 'tyrannosaurus-rex'] as const;

/** The whole stat block of each of those Beasts, for a creature that can cast the spell. */
function shapesOf(content: Content): Shape[] {
  return POLYMORPH_BEASTS.flatMap((index) => {
    const def = content.monster(index);
    if (!def) return [];
    const { int, wis, cha } = def.abilities;
    return [{ ...beastForm(def), mind: { int, wis, cha }, hitPoints: def.hitPoints, challengeRating: def.challengeRating, xp: def.xp }];
  });
}

export interface MonsterOptions {
  id: string;
  /** Display name, for example "Goblin 2". */
  name?: string;
  zone: string;
  side?: Side;
  /** Roll Hit Points from the Hit Dice instead of using the average. */
  rollHitPoints?: Rng;
}

/** The special senses of a stat block, when it has any. */
function sensesOf(def: MonsterDef): Senses | undefined {
  const senses = Object.fromEntries(SENSES.flatMap((sense) => (def.senses?.[sense] ? [[sense, def.senses[sense]]] : []))) as Senses;
  return Object.keys(senses).length > 0 ? senses : undefined;
}

export function monsterCombatant(def: MonsterDef, options: MonsterOptions): Combatant {
  const saveBonuses = monsterSaves(def);
  const hp = options.rollHitPoints ? Math.max(1, rollDice(def.hitDice, options.rollHitPoints).total) : def.hitPoints;
  const combatant: Combatant = {
    id: options.id,
    name: options.name ?? def.name,
    side: options.side ?? 'enemy',
    kind: 'monster',
    ref: def.index,
    size: def.size,
    creatureType: def.type,
    level: 0,
    proficiencyBonus: def.proficiencyBonus,
    abilities: { ...def.abilities },
    saveBonuses,
    ac: def.armorClass,
    armored: true,
    hp,
    hpMax: hp,
    tempHp: 0,
    ...gaitOf(def),
    initiativeBonus: abilityModifier(def.abilities.dex),
    resistances: [...def.resistances],
    vulnerabilities: [...def.vulnerabilities],
    immunities: [...def.immunities],
    conditionImmunities: [...def.conditionImmunities],
    zone: options.zone,
    conditions: [],
    effects: [],
    turn: undefined as never,
    reactionUsed: false,
    deathSaves: { successes: 0, failures: 0 },
    dead: false,
    stable: false,
    xp: def.xp,
    attacks: def.attacks.map((attack) => ({ ...attack, damage: attack.damage.map((roll) => ({ ...roll })) })),
    ...(def.multiattack ? { multiattack: def.multiattack.map((entry) => ({ ...entry, options: [...entry.options] })) } : {}),
    skillBonuses: { ...def.skills },
    ...(def.actions?.length ? { actions: structuredClone([...def.actions]) as MonsterAction[] } : {}),
    ...(def.passives ? { passives: structuredClone(def.passives) } : {}),
    ...(def.spellcasting ? { spellcasting: structuredClone(def.spellcasting) as MonsterSpellcasting } : {}),
    ...(def.legendary ? { legendary: structuredClone(def.legendary) as MonsterLegendary } : {}),
    ...(sensesOf(def) ? { senses: sensesOf(def) } : {}),
  };
  // Limited special actions start ready; Legendary Resistance has its uses for the day.
  const uses: Record<string, number> = Object.fromEntries(
    (def.actions ?? []).filter((action) => action.recharge !== undefined || action.perDay !== undefined).map((action) => [specialKey(action.name), action.perDay ?? 1]),
  );
  if (def.passives?.legendaryResistance) uses['legendary-resistance'] = def.passives.legendaryResistance;
  for (const entry of def.spellcasting?.spells ?? []) if (entry.perDay !== undefined) uses[innateKey(entry)] = entry.perDay;
  if (def.legendary) uses[LEGENDARY_ACTIONS] = def.legendary.uses;
  if (Object.keys(uses).length > 0) combatant.resources = uses;
  if (def.passives?.invisible) combatant.conditions.push({ id: 'invisible', source: 'trait' });
  combatant.turn = freshTurn(combatant);
  return combatant;
}

export interface EncounterSetup {
  /** Zones in order. Neighbours in the list are linked unless `links` says otherwise. */
  zones: Zone[];
  links?: Array<[string, string]>;
  combatants: Combatant[];
  /** True: there is cover everywhere, and whoever has no enemy next to it can hide. False: nobody hides here. Left out: the place decides (`canHideAt`). */
  canHide?: boolean;
  /** The light of the place; Bright Light when left out. */
  light?: Light;
  /** The table plays without the high ground rule (see `Encounter.levelGround`). */
  levelGround?: boolean;
  /** The table does not count Ammunition: nobody runs out of arrows (see `Combatant.ammo`). */
  freeAmmunition?: boolean;
  /** A surprised side rolls Initiative with Disadvantage. */
  surprised?: Side;
  /**
   * The battle map. Its regions are the zones, by id. A combatant that comes
   * with a square (`at`) stands there; the others line up in their zone.
   * Every fight has one; only an encounter without turns does without.
   */
  board?: Board;
}

/** What a fight starts from: an encounter with its battle map. */
export type FightSetup = EncounterSetup & { board: Board };

/**
 * Starting squares on a board. A side that has a zone to itself lines up along
 * its middle, facing the enemy: two such groups in neighbouring zones begin a
 * 30-foot walk apart. Two sides that share a zone face each other across its
 * middle, 15 feet apart, the party on the left.
 */
function lineUp(enc: Encounter): void {
  const board = enc.board!;
  const everyone = Object.values(enc.combatants);
  const taken = new Set<string>();
  const stand = (c: Combatant, at: { x: number; y: number }): void => {
    put(enc, c, at);
    for (const { x, y } of cellsOf(at, footprint(c.size))) taken.add(`${x},${y}`);
  };
  for (const c of everyone) if (c.at) stand(c, c.at);
  const zoneIndex = (c: Combatant): number => board.regions.findIndex((region) => region.id === c.zone);
  /** Where along the row of zones a side stands, on average. */
  const centre = (side: Side): number | undefined => {
    const at = everyone.filter((c) => c.side === side).map(zoneIndex);
    return at.length > 0 ? at.reduce((sum, index) => sum + index, 0) / at.length : undefined;
  };
  const centres: Record<Side, number | undefined> = { party: centre('party'), enemy: centre('enemy') };
  board.regions.forEach((region, index) => {
    const here = everyone.filter((c) => !c.at && c.zone === region.id);
    const middle = region.x + Math.floor(region.w / 2);
    for (const side of ['party', 'enemy'] as const) {
      const group = here.filter((c) => c.side === side);
      if (group.length === 0) continue;
      const shared = here.some((c) => c.side !== side);
      const others = centres[side === 'party' ? 'enemy' : 'party'];
      const right = side === 'party' ? 1 : -1;
      const facing = shared || others === undefined || others === index ? right : others > index ? 1 : -1;
      const front = shared ? middle + (facing === 1 ? -2 : 1) : middle;
      // `formation` puts the front rank one square inside the edge its group faces: a narrower lane moves that edge.
      const lane = facing === 1 ? { ...region, w: front + 2 - region.x } : { ...region, x: front - 1, w: region.x + region.w - (front - 1) };
      const squares = formation({ ...board, regions: [lane] }, region.id, group.map((c) => footprint(c.size)), facing, (x, y) => taken.has(`${x},${y}`));
      group.forEach((c, n) => stand(c, squares[n]!));
    }
  });
}

function buildEncounter(setup: EncounterSetup, mode: Encounter['mode']): Encounter {
  const zoneIds = new Set(setup.zones.map((zone) => zone.id));
  if (zoneIds.size === 0) throw new Error('An encounter needs at least one zone');
  const combatants: Record<string, Combatant> = {};
  for (const combatant of setup.combatants) {
    if (combatants[combatant.id]) throw new Error(`Two combatants share the id "${combatant.id}"`);
    if (!zoneIds.has(combatant.zone)) throw new Error(`${combatant.name} is placed in unknown zone "${combatant.zone}"`);
    combatants[combatant.id] = structuredClone(combatant);
    if (setup.freeAmmunition) delete combatants[combatant.id]!.ammo;
  }
  const links: Array<[string, string]> =
    setup.links ?? setup.zones.slice(1).map((zone, index) => [setup.zones[index]!.id, zone.id]);
  // Whoever cannot see in the dark came here with a light: it burns when the fight starts.
  const lights = mode === 'combat' && setup.light === 'dark' ? Object.values(combatants).flatMap((c) => (c.lamp && !c.dead && senseFeet(c, 'darkvision') === 0 ? [carriedLight(c, c.lamp)] : [])) : [];
  const enc: Encounter = {
    mode,
    zones: setup.zones.map((zone) => ({ ...zone })),
    links,
    canHide: setup.canHide ?? false,
    ...(setup.canHide === false ? { noHiding: true as const } : {}),
    ...(setup.light && setup.light !== 'bright' ? { light: setup.light } : {}),
    ...(lights.length > 0 ? { lights } : {}),
    ...(setup.levelGround ? { levelGround: true as const } : {}),
    round: 1,
    order: [],
    turnIndex: 0,
    initiative: {},
    combatants,
  };
  if (setup.board) {
    const missing = setup.zones.find((zone) => !setup.board!.regions.some((region) => region.id === zone.id));
    if (missing) throw new Error(`The board has no region for the zone "${missing.id}"`);
    enc.board = structuredClone(setup.board);
    lineUp(enc);
  }
  return enc;
}

const INITIATIVE: D20Kind = { on: 'initiative' };

/** Class features that give Advantage on Initiative. */
const INITIATIVE_EDGES = ['remarkable-athlete', 'feral-instinct'] as const;

/** Rolls Initiative and starts the first turn. */
export function startEncounter(setup: FightSetup, rng: Rng, decisions?: Decisions): CommandResult {
  const enc = buildEncounter(setup, 'combat');
  const ctx: Ctx = { enc, rng, events: [], ...(decisions ? { decisions } : {}) };
  const rolls = Object.values(enc.combatants).map((c) => {
    const edges = edgesFor(modsOf(c), INITIATIVE);
    const outside = partsFor(modsOf(c), INITIATIVE);
    const advantage = [...INITIATIVE_EDGES.filter((feature) => c.sheet?.features.includes(feature)).map(title), ...edges.advantage];
    const disadvantage = [...(setup.surprised === c.side ? ['Surprised'] : []), ...edges.disadvantage];
    const dex = abilityModifier(c.abilities.dex);
    // What a sheet adds to Initiative, by the name the player knows it by; whatever is left has none.
    const alert = c.sheet?.feats.includes('alert') ? c.sheet.proficiencyBonus : 0;
    const ambusher = c.sheet?.features.includes('dread-ambusher') ? Math.max(0, abilityModifier(c.abilities.wis)) : 0;
    const parts = [
      { label: ABILITY_NAMES.dex, value: dex },
      { label: 'Alert', value: alert },
      { label: 'Dread Ambusher', value: ambusher },
      { label: 'Other', value: c.initiativeBonus - dex - alert - ambusher },
      ...outside,
    ].filter((part) => part.value !== 0);
    playersRoll(ctx, c, testOf(c, { roll: 'initiative', ability: 'dex', source: 'Initiative' }, parts, advantage, disadvantage));
    const roll = rollD20(combineRollModes(advantage.length > 0, disadvantage.length > 0), rng, { rerollOnes: c.sheet?.traits.includes('luck') });
    return { c, natural: roll.natural, total: roll.natural + c.initiativeBonus + totalOf(outside) };
  });
  // Ties: higher Dexterity first, then the party, then a stable order by id.
  rolls.sort(
    (a, b) =>
      b.total - a.total ||
      b.c.abilities.dex - a.c.abilities.dex ||
      (a.c.side === b.c.side ? a.c.id.localeCompare(b.c.id) : a.c.side === 'party' ? -1 : 1),
  );
  enc.order = rolls.map((entry) => entry.c.id);
  for (const entry of rolls) enc.initiative[entry.c.id] = entry.total;
  ctx.events.push({
    type: 'combat_start',
    order: rolls.map((entry) => ({
      id: entry.c.id,
      name: entry.c.name,
      side: entry.c.side,
      initiative: entry.total,
      natural: entry.natural,
    })),
  });
  // Uncanny Metabolism: a Monk running low gets its Focus Points back as Initiative is rolled, once per Long Rest.
  for (const c of Object.values(enc.combatants)) {
    const focusMax = c.sheet?.resourcesMax['focus'] ?? 0;
    const focus = c.resources?.['focus'] ?? 0;
    if (!c.sheet?.features.includes('uncanny-metabolism') || (c.resources?.['uncanny-metabolism'] ?? 0) < 1 || c.dead || c.hp <= 0) continue;
    if (focus * 2 > focusMax && !(focus < focusMax && c.hp * 2 <= c.hpMax)) continue;
    c.resources!['uncanny-metabolism'] = 0;
    c.resources!['focus'] = focusMax;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'uncanny-metabolism', targets: [] });
    heal(ctx, c, rng.die(c.sheet.martialArtsDie) + c.level, { source: 'Uncanny Metabolism', sourceId: c.id });
  }
  // Whoever came into the dark with a light: the table is told that it burns.
  for (const light of enc.lights ?? []) {
    if (light.carriedBy !== undefined) ctx.events.push({ type: 'item', combatantId: light.carriedBy, item: light.source, name: light.name, targets: [], lit: true });
  }
  ctx.events.push({ type: 'round_start', round: 1 });
  beginTurn(ctx);
  return { encounter: enc, events: ctx.events };
}

/**
 * An encounter without turns, for what characters do outside a fight: casting
 * Cure Wounds after the battle, Mage Armor in the morning, Second Wind on the road.
 */
export function freeEncounter(combatants: Combatant[]): Encounter {
  const zone = combatants[0]?.zone ?? 'here';
  return buildEncounter({ zones: [{ id: zone, name: zone }], combatants: combatants.map((c) => ({ ...c, zone })) }, 'free');
}

/**
 * Outside a fight: fills in what each character can use there. For every item
 * that can be used, whom it would do something for right now: a Potion of
 * Healing is no use to someone unhurt, and a character at 0 Hit Points uses
 * nothing. And the spells the character can cast, each with how.
 */
export function withUsesOutside(views: readonly CharacterView[], party: readonly Character[], content: Content): CharacterView[] {
  const free = partyAtRest(party, content);
  return views.map((view) => {
    const user = free.combatants[view.id];
    const takers = (index: string): string[] => {
      if (!user || user.hp <= 0) return [];
      return itemTargets(free, user, index)?.map((c) => c.id) ?? (itemFits(user, index) ? [user.id] : []);
    };
    const casts = outsideCasts(free, view.id);
    const itemCasts = outsideCasts(free, view.id, 'items');
    const itemPowers = user && user.hp > 0 ? powerOptions(free, user, { action: true, bonus: true }) : [];
    const storing = user && user.hp > 0 ? storeOptions(free, user) : [];
    return {
      ...view,
      inventory: view.inventory.map((item) => (item.use ? { ...item, drinkers: takers(item.index) } : item)),
      ...(casts.length > 0 ? { casts } : {}),
      ...(itemCasts.length > 0 ? { itemCasts } : {}),
      ...(itemPowers.length > 0 ? { itemPowers } : {}),
      ...(storing.length > 0 ? { storing } : {}),
    };
  });
}

/** The whole party in an encounter without turns: the fallen too, for the spells that are for them. */
export function partyAtRest(party: readonly Character[], content: Content): Encounter {
  return freeEncounter(party.map((character) => characterCombatant(character, content, 'here')));
}

/** Writes what a fight changed back to the character record. Returns a new character. */
export function applyCombatant(character: Character, combatant: Combatant): Character {
  const sheet = combatant.sheet;
  if (!sheet) throw new Error(`${combatant.name} is not a character`);
  const longEffects: LongEffect[] = [];
  for (const effect of combatant.effects) {
    if (effect.id === 'mage-armor') longEffects.push({ id: 'mage-armor' });
    if (effect.id === 'aid') longEffects.push({ id: 'aid', hpBonus: effect.value ?? 5 });
    // Heroes' Feast lasts a day.
    if (effect.id === 'heroes-feast') longEffects.push({ id: 'heroes-feast', hpBonus: effect.value ?? 0 });
    // Death Ward lasts 8 hours and needs no Concentration, so it outlives the fight.
    if (effect.id === 'death-ward') longEffects.push({ id: 'death-ward' });
    // A Bardic Inspiration die keeps for an hour.
    if (effect.id === 'inspired') longEffects.push({ id: 'inspired', die: effect.value ?? 6 });
    // Antitoxin works for an hour.
    if (effect.id === 'antitoxin') longEffects.push({ id: 'antitoxin' });
    // The Darkvision spell lasts 8 hours and needs no Concentration.
    if (effect.id === 'darkvision') longEffects.push({ id: 'darkvision' });
  }
  const slotsMax = sheet.spellcasting?.slotsMax ?? [];
  const slotsUsed = slotsMax.map((max, index) => max - (combatant.slots?.[index] ?? max));
  // Spending a spell slot ends the chance a rest gave to change prepared spells.
  const cast = slotsUsed.some((used, index) => used > (character.slotsUsed[index] ?? 0));
  const { spellChange, conditions: _before, exhaustion: _tired, ...kept } = structuredClone(character);
  const next: Character = {
    ...kept,
    ...(spellChange && !cast ? { spellChange } : {}),
    hp: combatant.dead ? 0 : combatant.hp,
    tempHp: combatant.tempHp,
    slotsUsed,
    resourcesUsed: Object.fromEntries(
      Object.entries(usesMax(sheet)).map(([id, max]) => [id, max - (combatant.resources?.[id] ?? max)]),
    ),
    deathSaves: { ...combatant.deathSaves },
    dead: combatant.dead,
    // What the Material components of its spells used up is gone from the purse.
    gp: combatant.gp ?? character.gp,
    heroicInspiration: Number(combatant.heroicInspiration ?? character.heroicInspiration),
    hitDiceSpent: combatant.hitDice === undefined ? character.hitDiceSpent : Math.max(0, sheet.level - combatant.hitDice),
    longEffects,
    ...(combatant.exhaustion ? { exhaustion: combatant.exhaustion } : {}),
  };
  // Conditions that outlast the fight stay; whatever was cured in it is gone.
  for (const waiting of combatant.dormant ?? []) afflict(next, sheet, waiting);
  for (const { id, source, lasting, endsOnDamage, rides, slows, daily } of combatant.conditions) {
    if (lasting) afflict(next, sheet, { id, source, ends: lasting, ...(endsOnDamage ? { wakes: true } : {}), ...(rides ? { rides } : {}), ...(slows ? { slows } : {}), ...(daily ? { daily } : {}) });
  }
  relieve(next, () => false);
  // What was drunk or thrown is gone from the pack, and so is what was shot, less the half that is found again after the fight.
  const found = Object.entries(combatant.ammo ?? {}).map(([index, count]) => [index, count + Math.floor((combatant.shot?.[index] ?? 0) / 2)]);
  const left: Record<string, number> | undefined = combatant.items || found.length > 0 ? { ...combatant.items, ...Object.fromEntries(found) } : undefined;
  if (left) next.inventory = next.inventory.map((item) => (item.index in left ? { ...item, count: Math.min(item.count, left[item.index]!) } : item)).filter((item) => item.count > 0 || !(item.index in left));
  // The spells that wait in the character's items: what was cast into them, less what was cast out.
  const stored = Object.fromEntries(Object.entries(combatant.stored ?? {}).filter(([, kept]) => kept.length > 0));
  if (Object.keys(stored).length > 0) next.stored = stored;
  else delete next.stored;
  // Portent dice used in the fight are gone.
  if (combatant.portent?.length) next.portent = [...combatant.portent];
  else delete next.portent;
  return next;
}
