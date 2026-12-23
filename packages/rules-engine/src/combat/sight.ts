import type { ConditionId } from '../content.ts';
import { coverOf } from './space.ts';
import type { Combatant, EffectId, Encounter } from './types.ts';

/**
 * Who sees whom, and where there is shadow. Every rule that asks "can A see
 * B", "is B hidden", "is there dim light here" asks this file, as every rule
 * about place asks space.ts: light, Darkvision and fog come to live here
 * without a caller changing.
 *
 * As it stands: a creature is out of sight when it is Invisible (one that
 * hides has the same condition) and nothing outlines it. A Blinded viewer
 * sees nothing, and nobody sees through Total Cover. Light is one flag for
 * the whole fight (`Encounter.canHide`): with it there is cover to hide
 * behind and shadow to step into.
 */

const has = (c: Combatant, id: ConditionId): boolean => c.conditions.some((state) => state.id === id);
const under = (c: Combatant, id: EffectId): boolean => c.effects.some((state) => state.id === id);

/** Faerie Fire, or a light fixed on the creature, shows where it is whether it is Invisible or not. */
const outlined = (c: Combatant): boolean => under(c, 'faerie-fire') || under(c, 'lit');

/**
 * The target cannot be made out from where the viewer stands, however good
 * the viewer's eyes are. Attack rolls read this for the unseen attacker and
 * the unseen target; a viewer's own blindness is the Blinded condition's rule.
 */
export function concealedFrom(_enc: Encounter, _viewer: Combatant, target: Combatant): boolean {
  return has(target, 'invisible') && !outlined(target);
}

/** Whether the viewer sees the target: "a creature you can see". */
export function sees(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  return !has(viewer, 'blinded') && !concealedFrom(enc, viewer, target) && coverOf(enc, viewer, target) !== 'total';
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
    return source !== undefined && !source.dead && !under(source, 'banished') && coverOf(enc, c, source) !== 'total';
  });
}

/** The creature took the Hide action and nothing has given it away since. */
export const isHidden = (c: Combatant): boolean => c.conditions.some((state) => state.id === 'invisible' && state.source === 'hidden');

/** There is something here to hide behind: the Hide action needs it. */
export function hidingPlace(enc: Encounter, _c: Combatant): boolean {
  return enc.canHide;
}

/**
 * The creature stands in Dim Light or Darkness: where there is cover to hide
 * behind there is shadow too, the Darkness a creature holds up is around it,
 * and between fights nobody asks.
 */
export function inShadow(enc: Encounter, c: Combatant): boolean {
  return enc.mode !== 'combat' || enc.canHide || c.concentration === 'darkness';
}
