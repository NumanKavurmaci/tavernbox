import type { BuildPreview, CharacterBuild } from '@dnd/shared';

/** A character that is still being put together. */
export type Draft = Partial<CharacterBuild>;

export interface KitOption {
  id: 'a' | 'b' | 'c';
  items: { index: string; count: number }[];
  gp: number;
  /** The kit also holds the first tool picked with `classTools`. */
  chosenTool?: boolean;
}

export interface ClassOption {
  id: CharacterBuild['classId'];
  name: string;
  hitDie: number;
  savingThrows: string[];
  skillChoices: { choose: number; from: string[] };
  weaponTraining: string[];
  /** Weapon Mastery takes Melee weapons only. */
  meleeMastery?: boolean;
  /** Tool proficiencies the player picks. */
  toolChoices?: { choose: number; from: string[] };
  spellcastingAbility?: string;
  /** Character levels that give a feat. */
  featLevels?: number[];
  /** From which level the class has Expertise in how many skills: pairs of level and count. */
  expertise?: [number, number][];
  subclasses?: SubclassOption[];
  /** Spells the class always has prepared, by the character level that gives them. */
  spells?: Record<string, string[]>;
  /** From this level the prepared spells can also come from these other class lists. */
  secrets?: { level: number; lists: string[] };
  kits: KitOption[];
  /** One row per character level, starting at level 1. */
  levels: ({
    features: string[];
    /** How many weapons the class picks for Weapon Mastery at this level. */
    weaponMasteries?: number;
    /** How many Beast forms, Metamagic options and Eldritch Invocations the class knows at this level. */
    wildShapeForms?: number;
    metamagic?: number;
    invocations?: number;
    /** How many spells a Wizard's spellbook holds, without those a Savant feature adds. */
    spellbook?: number;
  } & CastingRow)[];
}

/** What a caster knows and can cast at a level. */
export interface CastingRow {
  cantrips?: number;
  preparedSpells?: number;
  spellSlots?: number[];
}

export interface SubclassOption {
  id: string;
  name: string;
  /** Features by the character level that gives them. */
  features: Record<string, string[]>;
  /** Spells the subclass always has prepared, by character level. */
  spells?: Record<string, string[]>;
  /** Spellcasting the subclass brings to a class without any: the class whose list it uses and a row per character level. */
  casting?: { list: string; levels: CastingRow[] };
}

export interface LineageOption {
  id: string;
  name: string;
  /** Cantrips it gives. */
  cantrips?: string[];
}

export interface SpeciesOption {
  id: CharacterBuild['speciesId'];
  name: string;
  sizes: string[];
  speed: number;
  darkvision: number;
  traits: string[];
  /** The cantrip it gives, whatever the lineage. */
  cantrip?: string;
  /** A list of skills to pick one from, or "any". */
  skillChoice?: string[] | 'any';
  needsSpellAbility?: boolean;
  extraOriginFeat?: boolean;
  lineageLabel?: string;
  lineages?: LineageOption[];
  /** What it speaks beside Common until the player picks. */
  languages?: readonly string[];
}

export interface BackgroundOption {
  id: CharacterBuild['backgroundId'];
  name: string;
  abilities: string[];
  feat: string;
  magicInitiateList?: string;
  skills: string[];
  /** The tool the background trains; without it, the one picked from `toolChoice`. */
  tool?: string;
  /** Tools to pick one of, which the kit then holds. */
  toolChoice?: string[];
  kit: { items: { index: string; count: number }[]; gp: number };
  gold: number;
}

export interface SpellOption {
  index: string;
  name: string;
  level: number;
  school: string;
  castingTime: string;
  ritual: boolean;
  concentration: boolean;
  /** False when the rules engine has no mechanics for the spell and the GM decides what it does. */
  supported: boolean;
}

export interface WeaponOption {
  index: string;
  name: string;
  category: string;
  damageDice: string;
  damageType: string;
  ranged: boolean;
  properties: string[];
  mastery?: string | null;
}

export interface InvocationOption {
  minLevel: number;
  /** Another invocation it builds on. */
  requires?: string;
  /** It is bound to one Warlock cantrip that deals damage. */
  cantrip?: boolean;
  /** It can be taken again for another cantrip or feat. */
  repeatable?: boolean;
}

export interface CompanionOption {
  name: string;
  dice: string;
  bonus: number;
  types: string[];
  /** It reaches enemies one zone away. */
  flies: boolean;
}

export interface BeastOption {
  index: string;
  name: string;
  challenge: string;
  size: string;
  /** The Druid level the form opens at. */
  minLevel: number;
}

export type ManeuverUse = 'narrative' | 'free' | 'attack' | 'hit' | 'miss' | 'bonus' | 'reaction';

/** What a General feat asks for and gives, besides raising an ability by 1. */
export interface GeneralFeatOption {
  /** The abilities it can raise. */
  abilities: string[];
  /** One of these scores must be 13 or higher. */
  minimum?: string[];
  requires?: 'shield' | 'heavy-armor' | 'spellcasting';
  /** It can be taken again with another choice. */
  repeatable?: boolean;
  /** A spell it always keeps prepared; the player adds a level 1 spell of these schools. */
  magic?: { spell: string; schools: string[] };
  /** A cantrip it teaches. */
  cantrip?: string;
  /** An Epic Boon: only for the feat of level 19, and it can raise an ability to 30. */
  epic?: boolean;
}

export interface PickFrom {
  choose: number;
  from: string[];
}

export interface Pregen {
  id: string;
  tagline: string;
  playstyle: string;
  build: CharacterBuild;
}

/** What the server offers for building a character: its rule tables, not ours. */
export interface CreationData {
  /** Feats a class level can give besides the Origin feats. */
  generalFeats: string[];
  originFeats: string[];
  /** For the feat of level 19; empty while the game stops short of it. */
  epicBoons?: string[];
  energyResistanceTypes?: string[];
  /** By feat; the Ability Score Improvement is not among them. */
  generalFeatDefs: Record<string, GeneralFeatOption>;
  /** The level 1 spells a feat lets the player choose from. */
  featSpells: Record<string, SpellOption[]>;
  elementalAdeptTypes: string[];
  /** Every tool there is, for a feat that trains any. */
  tools: string[];
  musicalInstruments: string[];
  /** Crafter: the tools the feat can teach, each with the items it makes after a Long Rest. */
  fastCrafting: Record<string, string[]>;
  /** Where the SRD texts of each class and subclass feature are filed. */
  implemented: { classId: string; subclassId?: string; feature: string; srdIndex: string }[];
  maxLevel: number;
  standardArray: number[];
  pointBuy: { budget: number; cost: Record<string, number> };
  /** The skills Scholar can give Expertise in; a server without the list leaves the check to the preview. */
  scholarSkills?: readonly string[];
  /** The languages to pick from beside Common; without the list the species decides. */
  languages?: readonly string[];
  classes: Record<string, ClassOption>;
  species: Record<string, SpeciesOption>;
  backgrounds: Record<string, BackgroundOption>;
  spells: Record<string, SpellOption[]>;
  weapons: WeaponOption[];
  /** Display names of the things in starting kits, by index. */
  items?: Record<string, string>;
  /** What some of those things are, by index; armor comes with its numbers. */
  itemDetails?: Record<string, { armor?: { category: string; baseAc: number; dexBonus: boolean; maxDexBonus?: number | null } }>;
  /** The options of build fields that are one pick from a list; land types come with the spells they keep prepared. */
  choices: Record<string, string[] | Record<string, { spells: Record<string, string[]> }>>;
  /** Metamagic options with their cost in Sorcery Points. */
  metamagic: Record<string, number>;
  /** Battle Master maneuvers with how each is used, and how many are known at each Fighter level. */
  maneuvers: Record<string, ManeuverUse>;
  combatSuperiority: { maneuvers: number }[];
  /** Features that let the player pick skills or tools, and from which list. */
  skillFeatures: Record<string, PickFrom>;
  toolFeatures: Record<string, PickFrom>;
  invocations: Record<string, InvocationOption>;
  /** Savant features by the school whose spells they add to the spellbook, with how many in all at each level (the index is the level). */
  savants?: Record<string, { school: string; spells: number[] }>;
  wildShapeForms: BeastOption[];
  /** The same for a Circle of the Moon Druid, whose forms reach a higher Challenge Rating. */
  moonForms: BeastOption[];
  /** Beast Master: the Primal Companions with the dice and damage types of their Beast's Strike. */
  companions: Record<string, CompanionOption>;
  pregens: Pregen[];
}

async function request<T>(serverUrl: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(new URL(path, serverUrl), init);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as T;
}

export function loadCreation(serverUrl: string, signal?: AbortSignal): Promise<CreationData> {
  return request<CreationData>(serverUrl, '/api/creation', signal ? { signal } : undefined);
}

/** The sheet a draft gives so far and what it still lacks. Nothing is saved. */
export function previewDraft(serverUrl: string, draft: Draft, signal: AbortSignal): Promise<BuildPreview> {
  return request<BuildPreview>(serverUrl, '/api/characters/preview', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(draft),
    signal,
  });
}

/** Six ability scores rolled by the server. */
export async function rollAbilities(serverUrl: string): Promise<number[]> {
  const { scores } = await request<{ scores: number[] }>(serverUrl, '/api/abilities/roll', { method: 'POST' });
  return scores;
}
