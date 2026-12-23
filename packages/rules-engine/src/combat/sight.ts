import { abilityModifier } from '../abilities.ts';
import type { ConditionId, Sense } from '../content.ts';
import { coverOf, distanceFeet, elsewhere } from './space.ts';
import { INCAPACITATING, type Combatant, type EffectId, type Encounter, type Light } from './types.ts';

/**
 * Who sees whom, and where there is shadow. Every rule that asks "can A see
 * B", "is B hidden", "is there dim light here" asks this file, as every rule
 * about place asks space.ts: light, Darkvision and fog come to live here
 * without a caller changing.
 *
 * As it stands: a creature is out of sight when it is Invisible (one that
 * hides has the same condition, for its enemies) or Heavily Obscured, and
 * nothing outlines it.
 * A place has one light (`Encounter.light`): Darkness obscures heavily, Dim
 * Light lightly, and Darkvision makes each one step better as far as it
 * reaches. Blindsight and Truesight make out whatever is within their reach.
 * A Blinded viewer sees nothing, and nobody sees through Total Cover. A
 * creature hides where no enemy has it in plain sight (`canHideAt`), and stays
 * hidden until it gives itself away, is found, or stands in plain sight.
 */

const has = (c: Combatant, id: ConditionId): boolean => c.conditions.some((state) => state.id === id);
const under = (c: Combatant, id: EffectId): boolean => c.effects.some((state) => state.id === id);

/** Faerie Fire, or a light fixed on the creature, shows where it is whether it is Invisible or not. */
const outlined = (c: Combatant): boolean => under(c, 'faerie-fire') || under(c, 'lit');

/** Invisible to this viewer. A creature that hides, hides from its enemies: its own side knows where it went. */
const unseenBy = (viewer: Combatant, target: Combatant): boolean =>
  target.conditions.some((state) => state.id === 'invisible' && !(state.source === 'hidden' && viewer.side === target.side));

/** The light where a creature stands. */
export const lightAt = (enc: Encounter, _c: Combatant): Light => enc.light ?? 'bright';

/** One of the viewer's special senses reaches the target. */
const reaches = (enc: Encounter, viewer: Combatant, target: Combatant, sense: Sense): boolean => {
  const feet = viewer.senses?.[sense];
  return feet !== undefined && distanceFeet(enc, viewer, target) <= feet;
};

/** Blindsight and Truesight make out what is within their reach, Invisible or in the dark. */
const perceives = (enc: Encounter, viewer: Combatant, target: Combatant): boolean => reaches(enc, viewer, target, 'blindsight') || reaches(enc, viewer, target, 'truesight');

export type Obscurity = 'none' | 'lightly' | 'heavily';
const OBSCURED: Record<Light, Obscurity> = { bright: 'none', dim: 'lightly', dark: 'heavily' };
/** What Darkvision makes of the light within its reach: Darkness as Dim Light, Dim Light as Bright Light. */
const BY_DARKVISION: Record<Light, Light> = { bright: 'bright', dim: 'bright', dark: 'dim' };

/** How hard the place where the target stands is to see into, for this viewer. */
export function obscuredAt(enc: Encounter, viewer: Combatant, target: Combatant): Obscurity {
  const light = lightAt(enc, target);
  return OBSCURED[reaches(enc, viewer, target, 'darkvision') ? BY_DARKVISION[light] : light];
}

/**
 * The target cannot be made out from where the viewer stands: it is Invisible
 * or Heavily Obscured, nothing outlines it, and no sense of the viewer's gets
 * past that. Attack rolls read this for the unseen attacker and the unseen
 * target; a viewer's own blindness is the Blinded condition's rule.
 */
export function concealedFrom(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  if (outlined(target) || perceives(enc, viewer, target)) return false;
  return unseenBy(viewer, target) || obscuredAt(enc, viewer, target) === 'heavily';
}

/** Whether the viewer sees the target: "a creature you can see". */
export function sees(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  if (viewer.id === target.id) return true;
  if (coverOf(enc, viewer, target, 'sight') === 'total') return false;
  if (has(viewer, 'blinded') && !reaches(enc, viewer, target, 'blindsight')) return false;
  return !concealedFrom(enc, viewer, target);
}

/**
 * Frightened, with the source of its fear in line of sight: the Disadvantage
 * on its attack rolls and ability checks holds. A fear that came from no
 * creature (a surge of wild magic) is always with it; one whose source is
 * behind Total Cover, dead or gone is not, for the moment.
 */
export function afraid(enc: Encounter, c: Combatant): boolean {
  return c.conditions.some((state) => {
    if (state.id !== 'frightened') return false;
    if (state.sourceId === undefined || state.sourceId === c.id) return true;
    const source = enc.combatants[state.sourceId];
    return source !== undefined && !source.dead && !elsewhere(source) && coverOf(enc, c, source, 'sight') !== 'total';
  });
}

/** The creature took the Hide action and nothing has given it away since. */
export const isHidden = (c: Combatant): boolean => c.conditions.some((state) => state.id === 'invisible' && state.source === 'hidden');

/** The DC of the Dexterity (Stealth) check of the Hide action. */
export const HIDE_DC = 15;

/** The total a hidden creature's Dexterity (Stealth) check came to: what finds it must reach that. Undefined for one no check hid (Mislead). */
export const stealthOf = (c: Combatant): number | undefined => c.conditions.find((state) => state.id === 'invisible' && state.source === 'hidden')?.stealth;

/** Its enemies that are there and awake: those it would hide from. */
const watchers = (enc: Encounter, c: Combatant): Combatant[] =>
  Object.values(enc.combatants).filter((foe) => foe.side !== c.side && !foe.dead && foe.hp > 0 && !elsewhere(foe) && !foe.conditions.some((state) => INCAPACITATING.includes(state.id)));

/** The enemies of a creature that are hiding somewhere a search could find them. */
export const sought = (enc: Encounter, c: Combatant): Combatant[] => Object.values(enc.combatants).filter((foe) => foe.side !== c.side && !foe.dead && !elsewhere(foe) && stealthOf(foe) !== undefined);

/**
 * The viewer has the creature in plain sight, were it not hiding: less than
 * Three-Quarters Cover between them, and neither Darkness nor a spell of
 * invisibility in the way. Blindsight and Truesight need only a clear path;
 * Tremorsense feels whoever hides within its reach.
 */
function inPlainSight(enc: Encounter, viewer: Combatant, c: Combatant): boolean {
  const cover = coverOf(enc, viewer, c, 'sight');
  if (cover === 'total') return false;
  if (perceives(enc, viewer, c) || reaches(enc, viewer, c, 'tremorsense')) return true;
  if (cover === 'three-quarters' || has(viewer, 'blinded')) return false;
  if (outlined(c)) return true;
  return !c.conditions.some((state) => state.id === 'invisible' && state.source !== 'hidden') && obscuredAt(enc, viewer, c) !== 'heavily';
}

/**
 * Passive Perception, as it bears on someone the creature has to make out by
 * eye: in a Lightly Obscured place the check would have Disadvantage, which
 * takes 5 from the passive score.
 */
export function passivePerception(enc: Encounter, viewer: Combatant, target: Combatant): number {
  const score = viewer.sheet?.passivePerception ?? 10 + (viewer.skillBonuses?.perception ?? abilityModifier(viewer.abilities.wis));
  return score - (dimTo(enc, viewer, target) ? 5 : 0);
}

/** The viewer has to peer into a Lightly Obscured place to make the target out, and no sense of its own spares it that. */
export const dimTo = (enc: Encounter, viewer: Combatant, target: Combatant): boolean => !perceives(enc, viewer, target) && obscuredAt(enc, viewer, target) === 'lightly';

/**
 * The creature can try to hide where it stands: Heavily Obscured, or behind
 * Three-Quarters or Total Cover, from every enemy that is watching. The Game
 * Master can call a scene full of cover (`Encounter.canHide`), or one where
 * nobody hides; between fights nobody asks.
 */
export function canHideAt(enc: Encounter, c: Combatant): boolean {
  if (enc.noHiding) return false;
  if (enc.canHide || enc.mode !== 'combat') return true;
  return watchers(enc, c).every((foe) => !inPlainSight(enc, foe, c));
}

/** The enemy whose Passive Perception a Stealth total does not reach: it has noticed the creature that tried to hide. */
export const noticedBy = (enc: Encounter, c: Combatant, stealth: number): Combatant | undefined => watchers(enc, c).find((foe) => passivePerception(enc, foe, c) > stealth);

/**
 * The creature stands in Dim Light or Darkness: where there is cover to hide
 * behind there is shadow too, the Darkness a creature holds up is around it,
 * and between fights nobody asks.
 */
export function inShadow(enc: Encounter, c: Combatant): boolean {
  return enc.mode !== 'combat' || enc.canHide || lightAt(enc, c) !== 'bright' || c.concentration === 'darkness';
}
