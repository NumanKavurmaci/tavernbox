import { hasSubclass } from '../class-parts.ts';
import { ABILITIES, ABILITY_NAMES, abilityModifier, type AbilityScores } from '../abilities.ts';
import {
  afflict,
  feltConditions,
  relieve,
  armorClass,
  characterModifiers,
  sheetOf,
  ASSASSINS_TOOLS,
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
  cursedBonds,
  wastedOf,
} from '../character.ts';
import { armorOf, carriedWeapons, coins, itemKey, itemTitle, magicAmmoOf } from '../gear.ts';
import { SENSES, dealsDamage, lastsLong, spellDice, type Content, type MonsterAction, type MonsterDef, type MonsterLegendary, type MonsterSpellcasting, type Senses, type SpellDice } from '../content.ts';
import { combineRollModes, rollD20 } from '../d20.ts';
import { edgesFor, partsFor, totalOf, type D20Kind } from '../modifiers.ts';
import type { Decisions } from '../decisions.ts';
import { rollDice } from '../dice.ts';
import { bestLight, itemUse } from '../items.ts';
import { title } from '../names.ts';
import type { Rng } from '../rng.ts';
import type { TableRules } from '../table-rules.ts';
import type { ClassId, InventoryItem } from '../classes.ts';
import { castingKit, intoKit } from './casting-kit.ts';
import { beginTurn, freshTurn } from './commands.ts';
import { readyHands } from './hands.ts';
import { cellsOf, footprint, formation, type Board } from './grid.ts';
import { put, within } from './space.ts';
import { modsOf } from './bonuses.ts';
import { LEGENDARY_ACTIONS, WISH, has, hasFeature, heal, innateKey, isIncapacitated, playersRoll, specialKey, testOf, type Ctx, levelAs } from './core.ts';
import { carriedLight, itemFits, itemTargets } from './items.ts';
import { senseFeet } from './sight.ts';
import { lackingOutside, outsideCasts, powerOptions, storeOptions } from './options.ts';
import { FAMILIAR_FORMS, familiarDef } from './summons.ts';
import { SUPPORTED_SPELLS } from './spells/index.ts';
import type { Allegiance, BeastForm, CarriedWeapon, Combatant, CommandResult, EffectId, EffectState, Encounter, Light, Shape, Side, Zone } from './types.ts';

/** Builds the combat copy of a character: everything a fight reads, with no link back to the record. */
export function characterCombatant(character: Character, content: Content, zone: string, side: Side = 'party', rules: Pick<Partial<TableRules>, 'spellComponents'> = {}): Combatant {
  const sheet = sheetOf(character, content);
  const mods = characterModifiers(character, content);
  const weapons = carriedWeapons(character, content);
  // What its magic items call to its side.
  const callable = Object.fromEntries((sheet.gearPowers ?? []).flatMap((power) => power.self?.summon?.creatures ?? []).flatMap((index) => { const def = content.monster(index); return def ? [[index, def] as const] : []; }));
  // Magic ammunition for the weapons it carries, by the bag entry.
  const magicAmmo = character.inventory.flatMap((item) => {
    const ammo = item.count > 0 ? magicAmmoOf(item, content) : undefined;
    return ammo && weapons.some((carried) => carried.def.ammunition === ammo.of) ? [{ ...ammo, count: item.count, shot: 0 }] : [];
  });
  // A pact weapon is conjured when it is needed, carried or not.
  const pact = sheet.pactWeapon ? content.weapon(sheet.pactWeapon) : undefined;
  if (pact && !weapons.some((carried) => carried.def.index === pact.index)) weapons.push({ def: pact, count: 1 });
  if (sheet.features.includes('psychic-blades')) weapons.push({ def: PSYCHIC_BLADE, count: 2 });
  const forms = sheet.wildShapeForms.flatMap((index) => {
    const def = content.monster(index);
    return def ? [beastForm(def)] : [];
  });
  const knows = (...spells: string[]): boolean => [...sheet.spells, ...(sheet.gearSpells ?? [])].some((known) => spells.includes(known.index));
  // A Wish duplicates other spells, by the spell itself or through Greater Divine Intervention: Polymorph among them.
  const wishes = sheet.spells.some((spell) => spell.index === WISH) || sheet.features.includes('greater-divine-intervention');
  const shapes = knows('shapechange', 'true-polymorph') ? shapesOf(content, true) : knows('polymorph') || wishes ? shapesOf(content, false) : [];
  const divineSpells = sheet.features.includes('divine-intervention') ? grantedSpells(sheet, content, DIVINE_LEVELS, 'cleric') : undefined;
  const wishSpells = wishes ? grantedSpells(sheet, content, WISH_LEVELS) : undefined;
  // What the rule data says its spells roll: the prepared ones, those of its gear, and those it can be granted.
  const spellDice = diceOf([...sheet.spells, ...(sheet.gearSpells ?? []), ...(divineSpells ?? []), ...(wishSpells ?? [])], content);
  const down = character.hp <= 0 && !character.dead;
  // A Beast Master's Primal Companion is with the Ranger without a spell: the beast the sheet names, as the record left it.
  const beside = structuredClone(character.companions ?? []);
  const primal = sheet.companion ? [beside.find((kept) => kept.kind === 'primal' && kept.form === sheet.companion) ?? { kind: 'primal' as const, form: sheet.companion }] : [];
  const companions = [...beside.filter((kept) => kept.kind !== 'primal'), ...primal];
  const focus = character.running?.find((spell) => spell.concentration);
  const bonds = cursedBonds(character, content);
  const lamp = bestLight(character.inventory.filter((item) => item.count > 0).map((item) => item.index));
  // Witch Sight: Truesight out to 30 feet. Boon of Truesight: out to 60.
  const truesight = sheet.feats.includes('boon-of-truesight') ? 60 : sheet.invocations.some((entry) => entry.id === 'witch-sight') ? 30 : 0;
  // Feral Senses: Blindsight out to 30 feet. Eyes of the Dark (Power of Shadow): 10 feet.
  const blindsight = sheet.features.includes('feral-senses') ? 30 : sheet.features.includes('power-of-shadow') ? 10 : 0;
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
    hpMax: Math.max(0, hitPointMaximum(sheet, character.longEffects) - wastedOf(character)),
    tempHp: character.tempHp,
    speed: walkingSpeed(sheet, character.equipped, content, mods),
    initiativeBonus: sheet.initiativeBonus,
    resistances: [...sheet.resistances],
    vulnerabilities: [...(sheet.vulnerabilities ?? [])],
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
    ...(character.curses?.length ? { curses: structuredClone(character.curses) } : {}),
    ...(bonds.length > 0 ? { cursedBonds: bonds.map((key) => ({ key, name: itemTitle(key, content) })) } : {}),
    ...(companions.length > 0 ? { companions } : {}),
    // A spell it concentrates on since before: another that asks for it, or a failed save, ends that one.
    ...(focus && character.hp > 0 && !character.dead ? { concentration: focus.spell } : {}),
    ...(sheet.features.includes('wild-companion') ? { familiars: FAMILIAR_FORMS.flatMap((form) => familiarDef(form, content) ?? []) } : {}),
    effects: character.longEffects.map((effect) => ({
      id: effect.id,
      ...('hpBonus' in effect ? { value: effect.hpBonus } : effect.id === 'inspired' ? { value: effect.die } : effect.id === 'giant-strength' ? { value: effect.score } : effect.id === 'regenerate' && effect.counted !== undefined ? { value: effect.counted } : {}),
      ...(effect.endsAt !== undefined ? { endsAt: effect.endsAt } : {}),
    })),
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
    // Assassin's Tools: an Assassin has its kits, whenever it was made.
    gear: [...character.inventory.filter((item) => item.count > 0).map((item) => item.index), ...(hasSubclass(sheet, 'assassin') ? ASSASSINS_TOOLS : [])],
    items: Object.fromEntries(character.inventory.filter((item) => item.count > 0 && itemUse(item.index)).map((item) => [item.index, item.count])),
    // What its weapons shoot. A bow with no arrows in the pack has nothing here, and cannot be shot.
    ammo: Object.fromEntries(character.inventory.filter((item) => item.count > 0 && shotBy(weapons, item.index)).map((item) => [item.index, item.count])),
    ...(magicAmmo.length > 0 ? { magicAmmo } : {}),
    ...(Object.keys(callable).length > 0 ? { callable } : {}),
    ...(rules.spellComponents ? { kit: castingKit(character, sheet.spells, content) } : {}),
    ...(divineSpells ? { divineSpells } : {}),
    ...(wishSpells ? { wishSpells } : {}),
    ...(sheet.spells.length + (sheet.gearSpells?.length ?? 0) > 0 ? { spellDice } : {}),
    ...(forms.length > 0 ? { forms } : {}),
    ...(shapes.length > 0 ? { shapes } : {}),
    ...(sheet.darkvision > 0 || truesight > 0 || blindsight > 0
      ? { senses: { ...(sheet.darkvision > 0 ? { darkvision: sheet.darkvision } : {}), ...(truesight > 0 ? { truesight } : {}), ...(blindsight > 0 ? { blindsight } : {}) } }
      : {}),
    ...(lamp ? { lamp } : {}),
    ...(Object.keys(mods).length > 0 ? { mods } : {}),
  };
  combatant.turn = freshTurn(combatant);
  if (combatant.kit) combatant.kit.held = down ? [] : readyHands(combatant);
  return combatant;
}

/** What the rule data says these spells roll. */
function diceOf(spells: readonly KnownSpell[], content: Content): Record<string, SpellDice> {
  return Object.fromEntries(
    spells.flatMap((known): Array<[string, SpellDice]> => {
      const dice = spellDice(content.spell(known.index));
      return dice ? [[known.index, dice]] : [];
    }),
  );
}

/** Divine Intervention casts a Cleric spell of level 5 or lower; Wish duplicates any other spell of level 8 or lower. */
const DIVINE_LEVELS = 5;
const WISH_LEVELS = 8;

/**
 * The spells a character can cast without having them prepared: those the
 * engine resolves, up to this level and of this class where one is given,
 * that are not cast as a Reaction. They are cast with its own spellcasting
 * ability.
 */
function grantedSpells(sheet: CharacterSheet, content: Content, levels: number, of?: ClassId): KnownSpell[] {
  const ability = sheet.classes && of === 'cleric' ? 'wis' : (sheet.spellcasting?.ability ?? 'wis');
  // By level, then by name: the order is the list's own, whatever order the engine keeps its spells in.
  return [...SUPPORTED_SPELLS].sort().flatMap((index): KnownSpell[] => {
    const info = content.spell(index);
    if (!info || (of && !info.classes.includes(of)) || info.level < 1 || info.level > levels || info.castingTime === 'reaction') return [];
    return [
      {
        index,
        name: info.name,
        level: info.level,
        ability,
        source: 'class',
        ...(sheet.classes && of === 'cleric' ? { of } : {}),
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
/** Thief's Reflexes: how far below the Thief's Initiative its second turn of the first round comes. */
const REFLEXES_LATER = 10;
/** What a feature fills up as Initiative is rolled: the pool, and how many uses it has at the least after that. */
const TOPPED_UP: ReadonlyArray<readonly [name: string, pool: string, least: number, has: (sheet: CharacterSheet) => boolean]> = [
  ['superior-inspiration', 'bardic-inspiration', 2, (sheet) => sheet.features.includes('superior-inspiration')],
  ['archdruid', 'wild-shape', 1, (sheet) => sheet.features.includes('archdruid')],
  // Boon of Fate: Improve Fate is back whenever Initiative is rolled.
  ['improve-fate', 'improve-fate', 1, (sheet) => sheet.feats.includes('boon-of-fate')],
];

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
    ...(def.actions?.length ? { actions: structuredClone([...def.actions]) as MonsterAction[] } : {}),
    ...(def.passives?.bonusActions ? { bonusActions: [...def.passives.bonusActions] } : {}),
  };
}

/**
 * The Beasts Polymorph offers, from the weakest to the strongest: one for
 * each Challenge Rating a creature of the game's levels can be turned into,
 * the one with the most Hit Points that is not a swimmer.
 */
export const POLYMORPH_BEASTS = ['rat', 'wolf', 'black-bear', 'giant-hyena', 'saber-toothed-tiger', 'giant-scorpion', 'hippopotamus', 'triceratops', 'mammoth', 'giant-ape', 'tyrannosaurus-rex'] as const;

/**
 * What Shapechange and True Polymorph offer besides those Beasts: creatures
 * of the Challenge Ratings a caster of those spells reaches, none of them a
 * Construct or an Undead.
 */
export const GREATER_SHAPES = ['troll', 'young-red-dragon', 'storm-giant', 'planetar', 'adult-red-dragon', 'balor', 'pit-fiend', 'ancient-white-dragon'] as const;

/**
 * The whole stat block of each of those Beasts, for a creature that can cast
 * the spell; with `greater`, of the other creatures too, all of them from the
 * weakest to the strongest.
 */
function shapesOf(content: Content, greater: boolean): Shape[] {
  const beasts: readonly string[] = POLYMORPH_BEASTS;
  return [...beasts, ...(greater ? GREATER_SHAPES : [])]
    .flatMap((index): Shape[] => {
      const def = content.monster(index);
      if (!def) return [];
      const { int, wis, cha } = def.abilities;
      const shape: Shape = { ...beastForm(def), mind: { int, wis, cha }, hitPoints: def.hitPoints, challengeRating: def.challengeRating, xp: def.xp };
      if (beasts.includes(index)) return [shape];
      const { legendaryResistance: _, ...passives } = def.passives ?? {};
      return [
        {
          ...shape,
          greater: structuredClone({
            resistances: [...def.resistances],
            vulnerabilities: [...def.vulnerabilities],
            immunities: [...def.immunities],
            conditionImmunities: [...def.conditionImmunities],
            ...(Object.keys(passives).length > 0 ? { passives } : {}),
          }),
        },
      ];
    })
    .sort((a, b) => a.challengeRating - b.challengeRating);
}

export interface MonsterOptions {
  id: string;
  /** Display name, for example "Goblin 2". */
  name?: string;
  zone: string;
  side?: Allegiance;
  /** Roll Hit Points from the Hit Dice instead of using the average. */
  rollHitPoints?: Rng;
  /** The fight is in this monster's lair, when its stat block has one (`MonsterDef.lairXp`). */
  lair?: boolean;
}

/** The special senses of a stat block, when it has any. */
function sensesOf(def: MonsterDef): Senses | undefined {
  const senses = Object.fromEntries(SENSES.flatMap((sense) => (def.senses?.[sense] ? [[sense, def.senses[sense]]] : []))) as Senses;
  return Object.keys(senses).length > 0 ? senses : undefined;
}

export function monsterCombatant(def: MonsterDef, options: MonsterOptions): Combatant {
  const saveBonuses = monsterSaves(def);
  const hp = options.rollHitPoints ? Math.max(1, rollDice(def.hitDice, options.rollHitPoints).total) : def.hitPoints;
  /** At home it has one more Legendary Resistance and one more Legendary Action, and is worth more. */
  const home = options.lair === true && def.lairXp !== undefined ? 1 : 0;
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
    initiativeBonus: def.initiative ?? abilityModifier(def.abilities.dex),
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
    xp: home ? def.lairXp! : def.xp,
    attacks: def.attacks.map((attack) => ({ ...attack, damage: attack.damage.map((roll) => ({ ...roll })) })),
    ...(def.multiattack ? { multiattack: def.multiattack.map((entry) => ({ ...entry, options: [...entry.options] })) } : {}),
    skillBonuses: { ...def.skills },
    ...(def.actions?.length ? { actions: structuredClone([...def.actions]) as MonsterAction[] } : {}),
    ...(def.passives ? { passives: structuredClone(def.passives) } : {}),
    ...(def.spellcasting ? { spellcasting: structuredClone(def.spellcasting) as MonsterSpellcasting } : {}),
    ...(def.legendary ? { legendary: { ...(structuredClone(def.legendary) as MonsterLegendary), uses: def.legendary.uses + home } } : {}),
    ...(sensesOf(def) ? { senses: sensesOf(def) } : {}),
  };
  // Limited special actions start ready; Legendary Resistance has its uses for the day.
  const uses: Record<string, number> = Object.fromEntries(
    (def.actions ?? []).filter((action) => action.recharge !== undefined || action.perDay !== undefined).map((action) => [specialKey(action.name), action.perDay ?? 1]),
  );
  if (def.passives?.legendaryResistance) uses['legendary-resistance'] = def.passives.legendaryResistance + home;
  for (const entry of def.spellcasting?.spells ?? []) if (entry.perDay !== undefined) uses[innateKey(entry)] = entry.perDay;
  if (combatant.legendary) uses[LEGENDARY_ACTIONS] = combatant.legendary.uses;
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
  /** Friends whose turns follow each other share them (see `Encounter.sharedTurns`). */
  sharedTurns?: boolean;
  /** The table plays with the Ready action (see `Encounter.readyAction`). */
  readyAction?: boolean;
  /** The table does not count Ammunition: nobody runs out of arrows (see `Combatant.ammo`). */
  freeAmmunition?: boolean;
  /** The fight is under water (see `Encounter.underwater`). */
  underwater?: boolean;
  /** The table's limit on the creatures one creature keeps called at a time (see `Encounter.controlLimit`). */
  controlLimit?: number;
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
    ...(setup.sharedTurns ? { sharedTurns: true as const } : {}),
    ...(setup.readyAction ? { readyAction: true as const } : {}),
    ...(setup.underwater ? { underwater: true as const } : {}),
    ...(setup.controlLimit !== undefined ? { controlLimit: setup.controlLimit } : {}),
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

/** The fight as it stands before anyone has rolled Initiative: who is there, and where. */
export const beforeInitiative = (setup: FightSetup): Encounter => buildEncounter(setup, 'combat');

const INITIATIVE: D20Kind = { on: 'initiative' };

/** Class features that give Advantage on Initiative. */
const INITIATIVE_EDGES = ['remarkable-athlete', 'feral-instinct'] as const;

/** Rolls Initiative and starts the first turn. */
export function startEncounter(setup: FightSetup, rng: Rng, decisions?: Decisions): CommandResult {
  const enc = buildEncounter(setup, 'combat');
  const ctx: Ctx = { enc, rng, events: [], ...(decisions ? { decisions } : {}) };
  // Whoever follows a master in this fight rolls nothing: it plays right after its master.
  const followers = (id: string): Combatant[] => Object.values(enc.combatants).filter((c) => c.masterId === id);
  const rolls = Object.values(enc.combatants).filter((c) => !c.masterId || !enc.combatants[c.masterId]).map((c) => {
    const edges = edgesFor(modsOf(c), INITIATIVE);
    const outside = partsFor(modsOf(c), INITIATIVE);
    const advantage = [...INITIATIVE_EDGES.filter((feature) => c.sheet?.features.includes(feature)).map(title), ...(has(c, 'invisible') ? ['Invisible'] : []), ...edges.advantage];
    const disadvantage = [...(setup.surprised === c.side ? ['Surprised'] : []), ...(isIncapacitated(c) ? ['Incapacitated'] : []), ...edges.disadvantage];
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
  // Tandem Footwork: a dancing Bard spends a use of Bardic Inspiration, and it and its allies within 30 feet add the die to their Initiative.
  // (The die is rolled after the d20s, so that a fight without such a Bard rolls exactly what it always did.)
  const tandem = new Map<string, number>();
  for (const bard of Object.values(enc.combatants)) {
    if (!hasFeature(bard, 'tandem-footwork') || (bard.resources?.['bardic-inspiration'] ?? 0) < 1 || isIncapacitated(bard) || bard.dead || bard.settings?.reactions?.['tandem-footwork'] === false) continue;
    bard.resources!['bardic-inspiration']! -= 1;
    const die = rng.die(bard.sheet?.inspirationDie || 6);
    const led = Object.values(enc.combatants).filter((c) => c.side === bard.side && !c.dead && (c.id === bard.id || within(enc, bard, c, 30)));
    for (const c of led) tandem.set(c.id, Math.max(tandem.get(c.id) ?? 0, die));
    ctx.events.push({ type: 'feature', combatantId: bard.id, feature: 'tandem-footwork', targets: led.filter((c) => c.id !== bard.id).map((c) => c.id), roll: die });
  }
  for (const entry of rolls) entry.total += tandem.get(entry.c.id) ?? 0;
  // Ties: higher Dexterity first, then the party, then a stable order by id.
  rolls.sort(
    (a, b) =>
      b.total - a.total ||
      b.c.abilities.dex - a.c.abilities.dex ||
      (a.c.side === b.c.side ? a.c.id.localeCompare(b.c.id) : a.c.side === 'party' ? -1 : 1),
  );
  const turns = rolls.flatMap((entry) => [entry, ...followers(entry.c.id).map((c) => ({ ...entry, c }))]);
  enc.order = turns.map((entry) => entry.c.id);
  for (const entry of turns) enc.initiative[entry.c.id] = entry.total;
  // Thief's Reflexes: a second turn in the first round, at the Thief's Initiative minus 10.
  const twice = rolls.filter((entry) => hasFeature(entry.c, 'thiefs-reflexes')).map((entry) => ({ id: entry.c.id, at: entry.total - REFLEXES_LATER }));
  if (twice.length > 0) enc.extraTurns = twice.sort((a, b) => b.at - a.at);
  ctx.events.push({
    type: 'combat_start',
    order: turns.map((entry) => ({
      id: entry.c.id,
      name: entry.c.name,
      side: entry.c.side,
      initiative: entry.total,
      natural: entry.natural,
    })),
  });
  // Persistent Rage: a Barbarian with no Rage left has them all again as Initiative is rolled, once per Long Rest.
  for (const c of Object.values(enc.combatants)) {
    if (!c.sheet?.features.includes('persistent-rage') || (c.resources?.['persistent-rage'] ?? 0) < 1 || (c.resources?.['rage'] ?? 0) > 0 || c.dead) continue;
    c.resources!['persistent-rage'] = 0;
    c.resources!['rage'] = c.sheet.resourcesMax['rage'] ?? 0;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'persistent-rage', targets: [] });
  }
  // Superior Inspiration: a Bard has two uses of Bardic Inspiration as Initiative is rolled. Archdruid, Evergreen Wild Shape: a Druid with none left has one use of Wild Shape.
  for (const [feature, pool, least, has] of TOPPED_UP) {
    for (const c of Object.values(enc.combatants)) {
      const most = Math.min(least, c.sheet?.resourcesMax[pool] ?? 0);
      if (!c.sheet || !has(c.sheet) || c.dead || (c.resources?.[pool] ?? 0) >= most) continue;
      c.resources![pool] = most;
      ctx.events.push({ type: 'feature', combatantId: c.id, feature, targets: [] });
    }
  }
  // Uncanny Metabolism: a Monk running low gets its Focus Points back as Initiative is rolled, once per Long Rest.
  for (const c of Object.values(enc.combatants)) {
    const focusMax = c.sheet?.resourcesMax['focus'] ?? 0;
    const focus = c.resources?.['focus'] ?? 0;
    // Perfect Focus: without Uncanny Metabolism, a Monk with 3 Focus Points or fewer starts the fight with 4.
    const topUp = (): void => {
      if (!c.sheet?.features.includes('perfect-focus') || focus > 3 || c.dead) return;
      c.resources!['focus'] = Math.min(focusMax, 4);
      ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'perfect-focus', targets: [] });
    };
    if (!c.sheet?.features.includes('uncanny-metabolism') || (c.resources?.['uncanny-metabolism'] ?? 0) < 1 || c.dead || c.hp <= 0) {
      topUp();
      continue;
    }
    if (focus * 2 > focusMax && !(focus < focusMax && c.hp * 2 <= c.hpMax)) {
      topUp();
      continue;
    }
    c.resources!['uncanny-metabolism'] = 0;
    c.resources!['focus'] = focusMax;
    ctx.events.push({ type: 'feature', combatantId: c.id, feature: 'uncanny-metabolism', targets: [] });
    heal(ctx, c, rng.die(c.sheet.martialArtsDie) + levelAs(c, 'monk'), { source: 'Uncanny Metabolism', sourceId: c.id });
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
export function freeEncounter(combatants: Combatant[], controlLimit?: number): Encounter {
  const zone = combatants[0]?.zone ?? 'here';
  return buildEncounter({ zones: [{ id: zone, name: zone }], combatants: combatants.map((c) => ({ ...c, zone })), ...(controlLimit !== undefined ? { controlLimit } : {}) }, 'free');
}

/** Fighters as `encounter` has them by now, each back in the zone it came from: `freeEncounter` puts them all in one. */
export function backInPlace(fighters: readonly Combatant[], encounter: Encounter): Combatant[] {
  return fighters.map((fighter) => ({ ...encounter.combatants[fighter.id]!, zone: fighter.zone }));
}

/**
 * Outside a fight: fills in what each character can use there. For every item
 * that can be used, whom it would do something for right now: a Potion of
 * Healing is no use to someone unhurt, and a character at 0 Hit Points uses
 * nothing. And the spells the character can cast, each with how.
 */
export function withUsesOutside(views: readonly CharacterView[], party: readonly Character[], content: Content, rules: Pick<Partial<TableRules>, 'spellComponents'> = {}): CharacterView[] {
  const free = partyAtRest(party, content, undefined, rules);
  return views.map((view) => {
    const user = free.combatants[view.id];
    const takers = (index: string): string[] => {
      if (!user || user.hp <= 0) return [];
      return itemTargets(free, user, index)?.map((c) => c.id) ?? (itemFits(user, index) ? [user.id] : []);
    };
    const casts = outsideCasts(free, view.id);
    const itemCasts = outsideCasts(free, view.id, 'items');
    const short = lackingOutside(free, view.id);
    const itemPowers = user && user.hp > 0 ? powerOptions(free, user, { action: true, bonus: true }) : [];
    const storing = user && user.hp > 0 ? storeOptions(free, user) : [];
    return {
      ...view,
      inventory: view.inventory.map((item) => (item.use ? { ...item, drinkers: takers(item.index) } : item)),
      ...(casts.length > 0 ? { casts } : {}),
      ...(short.length > 0 ? { lacking: short } : {}),
      ...(itemCasts.length > 0 ? { itemCasts } : {}),
      ...(itemPowers.length > 0 ? { itemPowers } : {}),
      ...(storing.length > 0 ? { storing } : {}),
    };
  });
}

/** The whole party in an encounter without turns: the fallen too, for the spells that are for them. `controlLimit` is the table's limit on the creatures one character keeps. */
export function partyAtRest(party: readonly Character[], content: Content, controlLimit?: number, rules: Pick<Partial<TableRules>, 'spellComponents'> = {}): Encounter {
  return freeEncounter(party.map((character) => characterCombatant(character, content, 'here', 'party', rules)), controlLimit);
}

/** The effects of a fight that outlast it, as the character's record keeps each (how long: `LONG_EFFECT_MINUTES`). */
const OUTLASTING: Partial<Record<EffectId, (effect: EffectState) => LongEffect>> = {
  'mage-armor': () => ({ id: 'mage-armor' }),
  aid: (effect) => ({ id: 'aid', hpBonus: effect.value ?? 5 }),
  'heroes-feast': (effect) => ({ id: 'heroes-feast', hpBonus: effect.value ?? 0 }),
  'death-ward': () => ({ id: 'death-ward' }),
  'mind-blank': () => ({ id: 'mind-blank' }),
  foresight: () => ({ id: 'foresight' }),
  inspired: (effect) => ({ id: 'inspired', die: effect.value ?? 6 }),
  antitoxin: () => ({ id: 'antitoxin' }),
  'giant-strength': (effect) => ({ id: 'giant-strength', score: effect.value ?? 0 }),
  darkvision: () => ({ id: 'darkvision' }),
  'water-breathing': () => ({ id: 'water-breathing' }),
  regenerate: (effect) => ({ id: 'regenerate', ...(effect.value !== undefined ? { counted: effect.value } : {}) }),
};

/** True for what one of these weapons shoots. */
const shotBy = (weapons: readonly CarriedWeapon[], index: string): boolean => weapons.some((carried) => carried.def.ammunition === index);

/**
 * What a character is handed in the middle of a fight, and the coins it gains or pays there. The combatant keeps its
 * own count of the coins, of what can be used in a fight and of what its weapons shoot: what it is not told of here
 * would be taken for spent when the fight is written back.
 */
export function handIn(combatant: Combatant, items: ReadonlyArray<Pick<InventoryItem, 'index' | 'base' | 'count'>>, gp = 0): void {
  if (combatant.gp !== undefined) combatant.gp = coins(combatant.gp + gp);
  intoKit(combatant, items);
  for (const item of items) {
    if (combatant.gear && !combatant.gear.includes(item.index)) combatant.gear.push(item.index);
    if (itemUse(item.index)) (combatant.items ??= {})[item.index] = (combatant.items[item.index] ?? 0) + item.count;
    // No `ammo` at a table that does not count what is shot.
    if (combatant.ammo && shotBy(combatant.weapons ?? [], item.index)) combatant.ammo[item.index] = (combatant.ammo[item.index] ?? 0) + item.count;
  }
}

/**
 * Writes what a fight changed back to the character record. Returns a new
 * character. `followers` are the creatures that followed it in the fight: its
 * companions among them have their Hit Points written back.
 */
export function applyCombatant(character: Character, combatant: Combatant, followers: readonly Combatant[] = []): Character {
  const sheet = combatant.sheet;
  if (!sheet) throw new Error(`${combatant.name} is not a character`);
  // One that the fight began with keeps the hour it runs out at; one cast in it has none yet.
  // What an Antimagic Field had set aside when the fight ended is on the creature still.
  const longEffects = [...combatant.effects, ...(combatant.muted?.effects ?? [])].flatMap((effect): LongEffect[] => {
    const lasting = OUTLASTING[effect.id]?.(effect);
    return lasting ? [{ ...lasting, ...(effect.endsAt !== undefined ? { endsAt: effect.endsAt } : {}) }] : [];
  });
  const slotsMax = sheet.spellcasting?.slotsMax ?? [];
  const slotsUsed = slotsMax.map((max, index) => max - (combatant.slots?.[index] ?? max));
  // Spending a spell slot ends the chance a rest gave to change prepared spells.
  const cast = slotsUsed.some((used, index) => used > (character.slotsUsed[index] ?? 0));
  const { spellChange, conditions: _before, exhaustion: _tired, companions: _beside, curses: _cursed, attuned: bound, running: going, ...kept } = structuredClone(character);
  const running = (going ?? []).filter((spell) => !spell.concentration || combatant.concentration === spell.spell);
  // A bond with a cursed item that Remove Curse broke is over.
  const attuned = (bound ?? []).filter((key) => !combatant.unbound?.includes(key));
  // The companions as the fight left them: one that dropped to 0 Hit Points is no longer in the combatant's record.
  const companions = (combatant.companions ?? []).map(({ hp: before, ...companion }) => {
    const body = followers.find((c) => c.companion === companion.kind && c.nth === companion.nth && !c.gone);
    // Its Ranger has called the slain beast back: it is there before anything else happens.
    if (companion.kind === 'primal' && combatant.effects.some((state) => state.id === 'beast-returns')) return companion;
    const hp = body ? (body.hp < body.hpMax ? body.hp : undefined) : before;
    return { ...companion, ...(hp !== undefined ? { hp } : {}) };
  });
  const tired = (combatant.exhaustion ?? 0) - (combatant.dead ? 0 : (combatant.choked ?? 0));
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
    ...(combatant.waits ? { waits: { ...character.waits, ...combatant.waits } } : {}),
    ...(attuned.length > 0 ? { attuned } : {}),
    ...(combatant.curses?.length ? { curses: structuredClone(combatant.curses) } : {}),
    // Out of the fight it breathes again: what suffocating gave goes, unless it killed.
    ...(tired > 0 ? { exhaustion: tired } : {}),
    ...(companions.length > 0 ? { companions } : {}),
    ...(running.length > 0 ? { running } : {}),
  };
  // Conditions that outlast the fight stay; whatever was cured in it is gone.
  for (const waiting of combatant.dormant ?? []) afflict(next, sheet, waiting);
  for (const { id, source, lasting, endsOnDamage, rides, slows, daily } of [...combatant.conditions, ...(combatant.muted?.conditions ?? [])]) {
    if (lasting) afflict(next, sheet, { id, source, ends: lasting, ...(endsOnDamage ? { wakes: true } : {}), ...(rides ? { rides } : {}), ...(slows ? { slows } : {}), ...(daily ? { daily } : {}) });
  }
  relieve(next, () => false);
  // What was drunk or thrown is gone from the pack, and so is what was shot, less the half that is found again after the fight.
  const found = Object.entries(combatant.ammo ?? {}).map(([index, count]) => [index, count + Math.floor((combatant.shot?.[index] ?? 0) / 2)]);
  const left: Record<string, number> | undefined = combatant.items || found.length > 0 ? { ...combatant.items, ...Object.fromEntries(found) } : undefined;
  // What a spell made in the fight came on top of what was carried into it.
  const made = combatant.made ?? {};
  for (const index of Object.keys(made)) if (!next.inventory.some((item) => item.index === index)) next.inventory.push({ index, count: 0 });
  // What is used in a fight is counted in it (`left`); what is not simply grows by what was made.
  const counted = left ?? {};
  next.inventory = next.inventory
    .map((item) => ({ ...item, count: item.index in counted ? Math.min(item.count + (made[item.index] ?? 0), counted[item.index]!) : item.count + (made[item.index] ?? 0) }))
    .filter((item) => item.count > 0 || !(item.index in counted || item.index in made));
  // Magic ammunition that was shot is spent: none of it is found again.
  const shot = Object.fromEntries((combatant.magicAmmo ?? []).map((ammo) => [ammo.key, ammo.shot]));
  next.inventory = next.inventory.map((item) => ({ ...item, count: item.count - (shot[itemKey(item)] ?? 0) })).filter((item) => item.count > 0 || !shot[itemKey(item)]);
  // A Spell Scroll that was read has crumbled to dust.
  const read = combatant.read ?? {};
  next.inventory = next.inventory.map((item) => ({ ...item, count: item.count - (read[itemKey(item)] ?? 0) })).filter((item) => item.count > 0 || !(itemKey(item) in read));
  // The Material components its spells used up are gone.
  const usedUp = combatant.kit?.used;
  if (usedUp) next.inventory = next.inventory.map((item) => ({ ...item, count: item.count - (usedUp[itemKey(item)] ?? 0) })).filter((item) => item.count > 0 || !(itemKey(item) in usedUp));
  // The spells that wait in the character's items: what was cast into them, less what was cast out.
  const stored = Object.fromEntries(Object.entries(combatant.stored ?? {}).filter(([, kept]) => kept.length > 0));
  if (Object.keys(stored).length > 0) next.stored = stored;
  else delete next.stored;
  // Portent dice used in the fight are gone.
  if (combatant.portent?.length) next.portent = [...combatant.portent];
  else delete next.portent;
  return next;
}
