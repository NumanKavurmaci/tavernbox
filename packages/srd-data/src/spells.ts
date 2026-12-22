import type { DamageType, SpellInfo } from '@dnd/rules-engine';
import { asAbility, type Ability } from './ids.ts';
import { defineView, type SrdRef } from './raw.ts';

/** The rules engine's spell record, plus the casting details and the rules text. */
export interface SrdSpell extends SpellInfo {
  /** Casting time as the SRD words it, for example "Action" or "1 minute". */
  castingTimeText: string;
  /** Range as the SRD words it: "Self", "Touch", "60 feet". */
  range: string;
  /** Range in feet when the range is a plain distance. */
  rangeFeet?: number;
  components: ('V' | 'S' | 'M')[];
  material?: string;
  duration: string;
  /** Set when the spell makes a spell attack roll. */
  attack?: 'melee' | 'ranged';
  /** Set when targets make a saving throw. `onSuccess` says what a success does to the damage. */
  save?: { ability: Ability; onSuccess: 'none' | 'half' | 'other' };
  damage?: {
    type?: DamageType;
    /** Dice by the slot level used to cast the spell. */
    bySlotLevel?: Record<number, string>;
    /** Cantrip dice by character level (1, 5, 11, 17). */
    byCharacterLevel?: Record<number, string>;
  };
  /** Healing dice by slot level. "MOD" stands for the spellcasting ability modifier. */
  healing?: Record<number, string>;
  area?: { shape: string; size: number };
  description: string;
  higherLevel?: string;
}

function numberKeys(raw: Record<string, string>): Record<number, string> {
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [Number(key), value]));
}

function castingTime(text: string): SrdSpell['castingTime'] {
  if (text === 'Action') return 'action';
  if (text.startsWith('Bonus Action')) return 'bonus';
  if (text.startsWith('Reaction')) return 'reaction';
  return 'minutes';
}

const spellView = defineView<SrdSpell>('spells', (raw) => {
  const def: SrdSpell = {
    index: raw.index,
    name: raw.name,
    level: raw.level,
    school: raw.school.index,
    classes: raw.classes.map((c: SrdRef) => c.index),
    ritual: raw.ritual === true,
    concentration: raw.concentration === true,
    castingTime: castingTime(raw.casting_time),
    castingTimeText: raw.casting_time,
    range: raw.range,
    components: raw.components,
    duration: raw.duration,
    description: raw.description,
  };
  const feet = /^(\d+) feet$/.exec(raw.range);
  if (feet) def.rangeFeet = Number(feet[1]);
  if (raw.material) def.material = raw.material;
  if (raw.attack_type) def.attack = raw.attack_type;
  if (raw.dc) {
    def.save = { ability: asAbility(raw.dc.dc_type.index), onSuccess: raw.dc.dc_success ?? 'none' };
  }
  if (raw.damage) {
    def.damage = {
      ...(raw.damage.damage_type ? { type: raw.damage.damage_type.index as DamageType } : {}),
      ...(raw.damage.damage_at_slot_level
        ? { bySlotLevel: numberKeys(raw.damage.damage_at_slot_level) }
        : {}),
      ...(raw.damage.damage_at_character_level
        ? { byCharacterLevel: numberKeys(raw.damage.damage_at_character_level) }
        : {}),
    };
  }
  if (raw.heal_at_slot_level) def.healing = numberKeys(raw.heal_at_slot_level);
  if (raw.area_of_effect) def.area = { shape: raw.area_of_effect.type, size: raw.area_of_effect.size };
  if (raw.higher_level) def.higherLevel = raw.higher_level;
  return def;
});

export const findSpell = spellView.find;
export const getSpell = spellView.get;
export const allSpells = spellView.all;

/** The spell list of a class, up to and including a spell level, ordered by level then name. */
export function spellsForClass(classIndex: string, maxSpellLevel = 9): SrdSpell[] {
  return allSpells()
    .filter((spell) => spell.level <= maxSpellLevel && spell.classes.includes(classIndex))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}
