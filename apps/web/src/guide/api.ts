import type { MagicTraits } from '../model.ts';
import { findServer } from '../serverUrl.ts';

/** A spell as /api/guide gives it. Texts of the SRD in it are in English; words.ts says them in the page's language. */
export interface GuideSpell {
  index: string;
  name: string;
  /** 0 is a cantrip. */
  level: number;
  school: string;
  classes: string[];
  castingTime: string;
  range: string;
  components: string[];
  material?: string;
  duration: string;
  concentration: boolean;
  ritual: boolean;
  attack?: 'melee' | 'ranged';
  save?: { ability: string; onSuccess: 'none' | 'half' | 'other' };
  damage?: { type?: string; bySlotLevel?: Record<string, string>; byCharacterLevel?: Record<string, string> };
  /** By slot level; "MOD" stands for the spellcasting ability modifier. */
  healing?: Record<string, string>;
  area?: { shape: string; size: number };
  /** False when the engine has no mechanics for the spell and the GM decides what it does. */
  supported: boolean;
}

export interface GuideKit {
  items: { index: string; count: number; name: string }[];
  gp: number;
}

export interface GuideFeature {
  /** The index of its text in features.json: "cleric-channel-divinity". */
  index: string;
  name: string;
}

export interface GuideLevel {
  level: number;
  features: GuideFeature[];
}

/** A row of a class table: the features and spell slots, and the numbers only that class has. */
export interface GuideClassLevel extends GuideLevel {
  cantrips?: number;
  preparedSpells?: number;
  spellSlots?: number[];
  [column: string]: unknown;
}

export interface GuideSubclass {
  id: string;
  name: string;
  features: GuideLevel[];
  /** Always prepared, by the class level that grants them. */
  spells: Record<string, string[]>;
  /** Of a subclass that casts spells when its class does not. */
  casting?: { list: string; ability: string };
}

export interface GuideClass {
  id: string;
  name: string;
  hitDie: number;
  primaryAbilities: string[];
  primaryAbilityMode: 'any' | 'all';
  savingThrows: string[];
  skillChoices: { choose: number; from: string[] };
  armorTraining: string[];
  weaponTraining: string[];
  tools: string[];
  /** How many tools or instruments the player picks. */
  toolChoices?: number;
  spellcastingAbility?: string;
  kits: GuideKit[];
  levels: GuideClassLevel[];
  subclasses: GuideSubclass[];
}

export interface GuideItem {
  index: string;
  name: string;
  kind: string;
  magic: boolean;
  /** Plain items have a price and a weight in pounds. */
  costGp?: number;
  weight?: number;
  /** What a pack holds. */
  contents?: { index: string; name: string; count: number }[];
  weapon?: {
    category: string;
    ranged: boolean;
    damageDice: string;
    damageType: string;
    versatileDice?: string;
    properties: string[];
    mastery?: string;
    range?: { normal: number; long: number };
    /** What a magic weapon adds to its attack and damage rolls. */
    bonus?: number;
  };
  armor?: { category: string; baseAc: number; dexBonus: boolean; maxDexBonus?: number; strMinimum: number; stealthDisadvantage: boolean };
  /** Magic items: where it is worn, and the plain piece it is made from if that is always the same. */
  slot?: MagicTraits['slot'];
  base?: { index: string; name: string };
  rarity?: string;
  attunement?: true | { classes?: string[]; caster?: true; species?: string[] };
  charges?: number;
  /** Spells cast from it. */
  casts?: string[];
  /** False when the engine does nothing with it and the GM decides what it does. */
  supported: boolean;
}

export interface GuideSpecies {
  id: string;
  name: string;
  sizes: string[];
  speed: number;
  darkvision?: number;
  traits: GuideFeature[];
  lineageLabel?: string;
  lineages: { id: string; name: string }[];
}

export interface GuideBackground {
  id: string;
  name: string;
  abilities: string[];
  feat: string;
  skills: string[];
  tool?: string;
  /** The kit holds one of these, which is also the tool where the background names none. */
  toolChoice?: string[];
  kit: GuideKit;
}

export interface GuideFeat {
  index: string;
  name: string;
  type: string;
  minLevel?: number;
}

export interface GuideMonster {
  index: string;
  name: string;
  size: string;
  type: string;
}

export interface GuideData {
  spells: GuideSpell[];
  classes: GuideClass[];
  items: GuideItem[];
  species: GuideSpecies[];
  backgrounds: GuideBackground[];
  feats: GuideFeat[];
  monsters: GuideMonster[];
}

let data: Promise<GuideData> | undefined;

async function fetchData(): Promise<GuideData> {
  const { url } = await findServer(null);
  const answer = await fetch(new URL('/api/guide', url));
  if (!answer.ok) throw new Error(`/api/guide: ${answer.status}`);
  return (await answer.json()) as GuideData;
}

/** Asks once for as long as the page is open; after a failure the next call asks again. */
export function guideData(): Promise<GuideData> {
  return (data ??= fetchData().catch((problem: unknown) => {
    data = undefined;
    throw problem;
  }));
}
