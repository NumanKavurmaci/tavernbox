import type { ConditionId, DamageRoll, DamageType, MonsterAttack, MonsterDef, Size } from '@dnd/rules-engine';
import { ABILITIES, CONDITIONS, DAMAGE_TYPES, asAbility, isSkill, pick, type Ability, type Skill } from './ids.ts';
import { DAMAGE, diceOf, monsterLegendary, monsterSpecials, monsterSpellcasting } from './monster-specials.ts';
import { lazyJson } from './json.ts';
import { defineView, type SrdRef } from './raw.ts';
import { findSpell } from './spells.ts';

/** A monster attack in the rules engine's shape, plus what the engine leaves to the GM. */
export interface SrdMonsterAttack extends MonsterAttack {
  /** The full text of the action. */
  description: string;
  /** Damage that applies only in some cases, with the condition as the stat block words it. */
  conditionalDamage: { dice: string; type: DamageType; condition: string }[];
  /** What else a hit does, after the damage: conditions, saving throws, grapples. */
  rider?: string;
}

/** Anything in a stat block that is not a plain attack roll. */
export interface MonsterAbility {
  name: string;
  description: string;
  /** Saving throw the ability forces. */
  save?: { ability: Ability; dc: number };
  /** Recharges when a d6 rolls this number or higher. */
  rechargeOn?: number;
  usesPerDay?: number;
}

/** The rules engine's monster shape, plus the rest of the stat block for the GM and the UI. */
export interface SrdMonster extends MonsterDef {
  attacks: readonly SrdMonsterAttack[];
  alignment: string;
  /** Every movement mode in feet: walk, fly, swim, climb, burrow. */
  speeds: Record<string, number>;
  /** Special senses in feet: darkvision, blindsight, tremorsense, truesight. */
  senses: Record<string, number>;
  passivePerception: number;
  languages: string;
  gear?: string;
  /** Condition immunities as the data lists them, including Exhaustion. */
  allConditionImmunities: string[];
  traits: MonsterAbility[];
  /** Actions that are not attack rolls: breath weapons, spellcasting, special moves. */
  otherActions: MonsterAbility[];
  bonusActions: MonsterAbility[];
  reactions: MonsterAbility[];
  legendaryActions: MonsterAbility[];
  /** The Multiattack action as written. */
  multiattackText?: string;
}

const SCORE_FIELDS: Record<Ability, string> = {
  str: 'strength',
  dex: 'dexterity',
  con: 'constitution',
  int: 'intelligence',
  wis: 'wisdom',
  cha: 'charisma',
};

const feet = (text: unknown): number => Number(/\d+/.exec(String(text))?.[0] ?? 0);

function distances(raw: Record<string, unknown> | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw ?? {})) {
    if (typeof value === 'string' && /\d/.test(value)) out[key] = feet(value);
  }
  return out;
}

function ability(raw: any): MonsterAbility {
  const def: MonsterAbility = { name: raw.name, description: raw.desc };
  if (raw.dc?.dc_value) def.save = { ability: asAbility(raw.dc.dc_type.index), dc: raw.dc.dc_value };
  if (raw.usage?.type === 'recharge on roll') def.rechargeOn = raw.usage.min_value;
  if (raw.usage?.type === 'per day') def.usesPerDay = raw.usage.times;
  return def;
}

const ATTACK = /^(Melee or Ranged|Melee|Ranged) Attack Roll: \+(\d+)/;
const REACH = /reach (\d+) (?:ft\.?|feet)/;
const RANGE = /range (\d+)(?:\/(\d+))? (?:ft\.?|feet)/;

function attack(raw: any): SrdMonsterAttack | undefined {
  const head = ATTACK.exec(raw.desc);
  if (!head) return undefined;
  const hitAt = raw.desc.indexOf('Hit: ');
  const before = hitAt < 0 ? raw.desc : raw.desc.slice(0, hitAt);
  const hit: string = hitAt < 0 ? '' : raw.desc.slice(hitAt + 5);

  const def: SrdMonsterAttack = {
    name: raw.name,
    kind: head[1] === 'Ranged' ? 'ranged' : 'melee',
    attackBonus: Number(head[2]),
    damage: [],
    description: raw.desc,
    conditionalDamage: [],
  };
  const reach = REACH.exec(before);
  if (reach) def.reach = Number(reach[1]);
  else if (def.kind === 'melee') def.reach = 5;
  const range = RANGE.exec(before);
  if (range) def.range = { normal: Number(range[1]), long: Number(range[2] ?? range[1]) };

  // Walk the damage amounts of the hit text in order. An amount followed by
  // "if ..." or introduced by "or" applies only sometimes.
  const always: DamageRoll[] = [];
  const matches = [...hit.matchAll(DAMAGE)];
  let riderFrom = 0;
  let alternative = false;
  for (const [position, match] of matches.entries()) {
    const start = match.index;
    const end = start + match[0].length;
    const next = matches[position + 1]?.index ?? hit.length;
    const between = hit.slice(end, next);
    // Only amounts in the first sentence belong to the hit itself.
    if (hit.slice(riderFrom, start).includes('. ')) break;
    const type = match[3]!.toLowerCase();
    if (!(DAMAGE_TYPES as readonly string[]).includes(type)) continue;
    const dice = diceOf(match);
    const roll = { dice, type: type as DamageType };
    const condition = /^ ((?:if|at the start of|when|while) [^.]*)/.exec(between)?.[1];
    if (condition || alternative) {
      def.conditionalDamage.push({ ...roll, condition: condition ?? 'alternative damage, see the description' });
    } else {
      always.push(roll);
    }
    alternative = /^(, |—)or \d/.test(between);
    riderFrom = end;
  }
  def.damage = always;

  const rest = hit.slice(riderFrom).replace(/^[^.]*\.\s*/, '').trim();
  // "..., and the target has the Charmed condition." or "... and has the Prone condition."
  const clause = /^,? and ([^.]*\.)/.exec(hit.slice(riderFrom))?.[1];
  const sameSentence = !clause
    ? ''
    : /^(has|is|can't|can’t|takes|must) /.test(clause)
      ? `The target ${clause}`
      : clause.charAt(0).toUpperCase() + clause.slice(1);
  const rider = [sameSentence, rest].filter(Boolean).join(' ');
  if (matches.length === 0 && hit) def.rider = hit.trim();
  else if (rider) def.rider = rider;
  return def;
}

type MultiattackPart = { options: string[]; count: number };

/**
 * The Multiattack action in the engine's terms: make `count` attacks, each with
 * one of `options`. Parts that are not attack rolls (spellcasting, special
 * moves) are left out; the full sentence stays in the monster's notes.
 */
function multiattack(raw: any, attackNames: Set<string>): MultiattackPart[] | undefined {
  const part = (entry: any): MultiattackPart[] => {
    const count = Number(entry.count);
    return attackNames.has(entry.action_name) && Number.isInteger(count) && count > 0
      ? [{ options: [String(entry.action_name)], count }]
      : [];
  };
  const fromChoice = (choice: any): MultiattackPart[] => {
    const options: any[] = choice?.from?.options ?? [];
    const choose = Number(choice?.choose ?? 1);
    const first = options[0];
    if (!first) return [];
    const plain = options.every((option) => option.option_type === 'action');
    const sameCount = options.every((option) => Number(option.count) === choose);
    if (plain && (sameCount || choose > 1)) {
      // "Two attacks, using A or B in any combination".
      const names = options
        .filter((option) => Number(option.count) >= choose)
        .flatMap(part)
        .flatMap((entry) => entry.options);
      return names.length > 0 ? [{ options: names, count: choose }] : [];
    }
    // "A and B, or two C": the first alternative listed is the default.
    return (first.option_type === 'multiple' ? first.items : [first]).flatMap(part);
  };

  // Some stat blocks have a fixed part and a choice: "two Dagger attacks; it can
  // replace one with ...".
  const parts = [...(raw.actions ?? []).flatMap(part), ...fromChoice(raw.action_options)];
  const merged: MultiattackPart[] = [];
  for (const entry of parts) {
    const same = merged.find((m) => m.options.join('|') === entry.options.join('|'));
    if (same) same.count += entry.count;
    else merged.push({ ...entry });
  }
  return merged.length > 0 ? merged : undefined;
}

const SIZES: Record<string, Size> = {
  tiny: 'tiny',
  small: 'small',
  medium: 'medium',
  'medium or small': 'medium',
  large: 'large',
  huge: 'huge',
  gargantuan: 'gargantuan',
};

const note = (kind: string, entry: MonsterAbility): string => `${kind}: ${entry.name}. ${entry.description}`;

/** The Initiative bonus of the stat blocks that add Proficiency to it: the files in data/ leave it out. */
const initiatives = lazyJson<Record<string, number>>('data-extra/monster-initiative.json');

const monsterView = defineView<SrdMonster>('monsters', (raw) => {
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a, raw[SCORE_FIELDS[a]] as number]),
  ) as Record<Ability, number>;

  const savingThrows: Partial<Record<Ability, number>> = {};
  const skills: Partial<Record<Skill, number>> = {};
  for (const entry of raw.proficiencies ?? []) {
    const index: string = entry.proficiency.index;
    if (index.startsWith('saving-throw-')) savingThrows[asAbility(index.slice(13))] = entry.value;
    else if (index.startsWith('skill-') && isSkill(index.slice(6))) skills[index.slice(6) as Skill] = entry.value;
  }

  const attacks: SrdMonsterAttack[] = [];
  const otherActions: MonsterAbility[] = [];
  let multiattackRaw: any;
  for (const action of raw.actions ?? []) {
    if (action.name === 'Multiattack') {
      multiattackRaw = action;
      continue;
    }
    const parsed = attack(action);
    if (parsed) attacks.push(parsed);
    else otherActions.push(ability(action));
  }

  const traits: MonsterAbility[] = (raw.special_abilities ?? []).map(ability);
  const bonusActions: MonsterAbility[] = (raw.bonus_actions ?? []).map(ability);
  const reactions: MonsterAbility[] = (raw.reactions ?? []).map(ability);
  const legendaryActions: MonsterAbility[] = (raw.legendary_actions ?? []).map(ability);
  const speeds = distances(raw.speed);
  const allConditionImmunities: string[] = (raw.condition_immunities ?? []).map((c: SrdRef) => c.index);

  // What the engine plays by itself goes to it; the notes keep the rest for the GM.
  const specials = monsterSpecials({ attacks, traits, otherActions, bonusActions, reactions, ...(multiattackRaw ? { multiattackText: multiattackRaw.desc } : {}), ...(raw.senses ? { senses: raw.senses } : {}) });
  for (const a of attacks) Object.assign(a, specials.attacks.get(a.name));
  const spellcasting = monsterSpellcasting(
    {
      actions: raw.actions ?? [],
      bonusActions: raw.bonus_actions ?? [],
      reactions: raw.reactions ?? [],
      legendaryActions: raw.legendary_actions ?? [],
      ...(multiattackRaw ? { multiattackText: multiattackRaw.desc } : {}),
    },
    findSpell,
  );
  const legendary = monsterLegendary({ legendaryActions, attacks, actions: specials.actions, spells: spellcasting?.spells ?? [] });
  for (const action of legendary?.actions ?? []) specials.played.add(`Legendary Action: ${action.name}`);
  const unplayed = (kind: string, list: MonsterAbility[]): string[] => list.filter((entry) => !specials.played.has(`${kind}: ${entry.name}`)).map((entry) => note(kind, entry));
  const notes: string[] = [
    ...(multiattackRaw ? [`Multiattack: ${multiattackRaw.desc}`] : []),
    ...unplayed('Trait', traits),
    ...attacks.flatMap((a) => [
      ...(specials.played.has(`Conditional: ${a.name}`) ? [] : a.conditionalDamage.map((d) => `${a.name}: extra ${d.dice} ${d.type} damage ${d.condition}.`)),
      ...(a.rider && !specials.played.has(`Rider: ${a.name}`) ? [`${a.name}, on a hit: ${a.rider}`] : []),
    ]),
    ...unplayed('Action', otherActions),
    ...unplayed('Bonus Action', bonusActions),
    ...unplayed('Reaction', reactions),
    ...unplayed('Legendary Action', legendaryActions),
  ];

  const def: SrdMonster = {
    index: raw.index,
    name: raw.name,
    size: SIZES[String(raw.size).toLowerCase()] ?? 'medium',
    type: String(raw.type).toLowerCase(),
    armorClass: raw.armor_class[0].value,
    hitPoints: raw.hit_points,
    hitDice: String(raw.hit_points_roll ?? raw.hit_dice).replace(/\s+/g, ''),
    speed: speeds.walk ?? 0,
    ...(speeds.fly ? { fly: speeds.fly } : {}),
    ...(speeds.swim ? { swim: speeds.swim } : {}),
    abilities,
    proficiencyBonus: raw.proficiency_bonus,
    ...(initiatives()[raw.index] !== undefined ? { initiative: initiatives()[raw.index] } : {}),
    savingThrows,
    skills,
    resistances: pick<DamageType>(DAMAGE_TYPES, raw.damage_resistances ?? []),
    vulnerabilities: pick<DamageType>(DAMAGE_TYPES, raw.damage_vulnerabilities ?? []),
    immunities: pick<DamageType>(DAMAGE_TYPES, raw.damage_immunities ?? []),
    conditionImmunities: pick<ConditionId>(CONDITIONS, allConditionImmunities),
    challengeRating: raw.challenge_rating,
    xp: raw.xp,
    ...(raw.xp_in_lair ? { lairXp: raw.xp_in_lair } : {}),
    attacks,
    notes,
    alignment: raw.alignment,
    speeds,
    senses: distances(raw.senses),
    passivePerception: raw.senses?.passive_perception ?? 10,
    languages: raw.languages ?? '',
    allConditionImmunities,
    traits,
    otherActions,
    bonusActions,
    reactions,
    legendaryActions,
  };
  if (specials.actions.length > 0) def.actions = specials.actions;
  if (Object.keys(specials.passives).length > 0) def.passives = specials.passives;
  if (spellcasting) def.spellcasting = spellcasting;
  if (legendary) def.legendary = legendary;
  if (raw.gear) def.gear = raw.gear;
  if (multiattackRaw) {
    def.multiattackText = multiattackRaw.desc;
    const sequence = multiattack(multiattackRaw, new Set(attacks.map((a) => a.name)));
    if (sequence) def.multiattack = sequence;
  }
  return def;
});

export const findMonster = monsterView.find;
export const getMonster = monsterView.get;
export const allMonsters = monsterView.all;

/** Monsters within a Challenge Rating band, weakest first. */
export function monstersByChallenge(maxCr: number, minCr = 0): SrdMonster[] {
  return allMonsters()
    .filter((m) => m.challengeRating >= minCr && m.challengeRating <= maxCr)
    .sort((a, b) => a.challengeRating - b.challengeRating || a.name.localeCompare(b.name));
}

/** "1/8", "1/4", "1/2" or the whole number, as stat blocks print Challenge Rating. */
export function formatChallenge(cr: number): string {
  if (cr === 0.125) return '1/8';
  if (cr === 0.25) return '1/4';
  if (cr === 0.5) return '1/2';
  return String(cr);
}
