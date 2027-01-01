/**
 * The spells of the engine. `types.ts` says what a spell record is, the files
 * named after what spells do hold the records, `helpers.ts` what the records
 * share, and `targeting.ts` whom a casting reaches. `story.ts` names the
 * spells that are left to the story on purpose.
 */
import type { KnownSpell } from '../../character.ts';
import { bestowed, effect } from '../core.ts';
import type { Combatant } from '../types.ts';
import type { SpellMechanics } from './types.ts';
import { DAMAGE_SPELLS } from './damage.ts';
import { CONTROL_SPELLS } from './control.ts';
import { WARD_SPELLS } from './wards.ts';
import { HEALING_SPELLS } from './healing.ts';
import { SUMMON_SPELLS } from './summons.ts';
import { UTILITY_MOVES } from './utility.ts';
import { LIGHT_SPELLS } from './light.ts';
import { UTILITY_SPELLS } from './story.ts';

export * from './types.ts';
export { type UtilitySpell, UTILITY_SPELLS, spellRule } from './story.ts';
export { stormOfVengeance } from './control.ts';
export { prismaticLayers } from './damage.ts';
export { type Summoner, spirit, spiritForms } from './spirits.ts';
export { FEY_STEPS, LEAPS, beamCount, sculpted, sparedTargets, spiritualWeaponAttack, standing, teleport } from './helpers.ts';
export { type AreaHit, type AreaSpec, JOINING_METAMAGIC, METAMAGIC_ON_USE, aimArea, areaHit, areaReach, areaWorth, inSightFor, metamagicFits, metamagicLimit, openChoices, resolveArea, resolveTargets, spellChoices, targetSpec } from './targeting.ts';

/** One table out of the files. A spell with a record in two of them is a mistake that must not pass quietly. */
function gathered(...books: ReadonlyArray<Readonly<Record<string, SpellMechanics>>>): Record<string, SpellMechanics> {
  const all: Record<string, SpellMechanics> = {};
  for (const book of books) {
    for (const [index, mechanics] of Object.entries(book)) {
      if (Object.hasOwn(all, index)) throw new Error(`The spell "${index}" has two records`);
      all[index] = mechanics;
    }
  }
  return all;
}

/** Every spell the engine resolves itself, by SRD index. */
export const SPELLS: Readonly<Record<string, SpellMechanics>> = gathered(DAMAGE_SPELLS, CONTROL_SPELLS, WARD_SPELLS, HEALING_SPELLS, SUMMON_SPELLS, UTILITY_MOVES, LIGHT_SPELLS);

// A spell is resolved by the engine or in the story, never both.
for (const index of Object.keys(UTILITY_SPELLS)) {
  if (Object.hasOwn(SPELLS, index)) throw new Error(`The spell "${index}" is resolved by the engine and has a record among the spells of the story`);
}

/**
 * Spells the creature does not have prepared, cast once through Divine
 * Intervention or a Wish, that run on with an action of their own: while one
 * runs, that action is the creature's to take like a prepared spell's.
 */
export function runningBestowed(c: Combatant): KnownSpell[] {
  const seen = new Set((c.sheet?.spells ?? []).map((spell) => spell.index));
  return bestowed(c).filter((spell) => {
    const again = SPELLS[spell.index]?.again;
    if (seen.has(spell.index) || again === undefined || effect(c, again) === undefined) return false;
    seen.add(spell.index);
    return true;
  });
}

/** Spell indexes the engine resolves itself. */
export const SUPPORTED_SPELLS: readonly string[] = Object.keys(SPELLS);

export function hasSpellMechanics(index: string): boolean {
  return Object.hasOwn(SPELLS, index);
}

/** A spell a caster can put into an item that holds spells: one of its own, of level 1 or higher, that is cast on its own turn. The room in the item says how high. */
export const storable = (known: KnownSpell): boolean =>
  known.level >= 1 && !known.ritualOnly && !('from' in known) && (SPELLS[known.index]?.time ?? known.castingTime) !== 'reaction' && !SPELLS[known.index]?.onHit && !SPELLS[known.index]?.weapon;
