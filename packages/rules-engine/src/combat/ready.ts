/**
 * The Ready action (`Encounter.readyAction`, a rule a table may play with): a
 * creature holds one attack or one spell back until something happens, and
 * lets it go with its Reaction before its next turn starts.
 *
 * Here is what can be held back and whom it gets to; holding it and letting it
 * go are in `commands.ts`, with the attacks and the castings themselves.
 */
import { ammoLeft, carries, castingBlocked, isActive, mayHarm, present, ready } from './core.ts';
import { inHand, noHandToSpare } from './hands.ts';
import { sees } from './sight.ts';
import { REACH, clearTo, hostile, inReach, rangeFeet, weaponReach, within } from './space.ts';
import { SPELLS, areaReach, inSightFor, spellChoices, targetSpec, type SpellTarget } from './spells/index.ts';
import type { Combatant, Encounter, Readied } from './types.ts';
import type { KnownSpell } from '../character.ts';

/** Something a creature can hold back with the Ready action; send it as a `ready` command. */
export type ReadyOption =
  | { kind: 'attack'; /** Weapon index, "unarmed", or the name of a natural attack. */ weapon: string; name: string; thrown?: true; /** Feet it reaches, in melee or at long range. */ melee: boolean; feet: number }
  | { kind: 'spell'; spell: string; name: string; level: number; /** The slots that can pay for it; none for a cantrip. */ slotLevels: number[]; /** None for one that starts from its caster. */ feet?: number; choices?: readonly string[] };

/** How the spell finds its targets, if it is one to hold back: cast with an action, and aimed at enemies. */
export function readiedSpec(c: Combatant, known: KnownSpell): Exclude<SpellTarget, { type: 'self' }> | undefined {
  const mechanics = SPELLS[known.index];
  if (!mechanics || mechanics.onHit || mechanics.weapon || mechanics.leap || mechanics.calls !== undefined || mechanics.choiceFits || known.ritualOnly || mechanics.time !== 'action') return undefined;
  const spec = targetSpec(c, known, mechanics);
  if (spec.type === 'self' || (spec.type === 'area' ? !spec.shape || spec.shapeOf : spec.who === 'ally' || spec.dead)) return undefined;
  return known.harms || (known.rolls?.length ?? 0) > 0 || (spec.type === 'creatures' && spec.who === 'enemy') ? spec : undefined;
}

/** The weapons, natural attacks and spells the creature can hold back right now. */
export function readyOptions(enc: Encounter, c: Combatant): ReadyOption[] {
  if (!enc.readyAction || !c.sheet) return [];
  const attacks: ReadyOption[] = c.attacks
    ? c.attacks.map((attack) => ({ kind: 'attack', weapon: attack.name, name: attack.name, melee: attack.kind === 'melee', feet: attack.kind === 'melee' ? (attack.reach ?? REACH) : (attack.range?.long ?? REACH) }))
    : (c.weapons ?? [])
        .filter((w) => ready(c, w) && !(w.def.properties.includes('two-handed') && c.hasShield) && (inHand(c, w.def) || !noHandToSpare(enc, c, w.def)))
        // What is in hand comes first, as the one to offer.
        .sort((a, b) => Number(inHand(c, b.def)) - Number(inHand(c, a.def)))
        .flatMap(({ def }): ReadyOption[] => [
          ...(def.ranged ? [] : [{ kind: 'attack' as const, weapon: def.index, name: def.name, melee: true, feet: weaponReach(def.properties) }]),
          ...(def.range && (def.ranged || def.properties.includes('thrown')) ? [{ kind: 'attack' as const, weapon: def.index, name: def.name, ...(def.ranged ? {} : { thrown: true as const }), melee: false, feet: carries(enc, def.range, def) }] : []),
        ]);
  if (!c.attacks) attacks.push({ kind: 'attack', weapon: 'unarmed', name: 'Unarmed Strike', melee: true, feet: REACH });
  const spells = c.sheet.spells.flatMap((known): ReadyOption[] => {
    const spec = readiedSpec(c, known);
    if (!spec || castingBlocked(enc, c, known)) return [];
    const slotLevels = known.level === 0 || c.turn.slotSpent ? [] : (c.slots ?? []).flatMap((left, i) => (left > 0 && i + 1 >= known.level ? [i + 1] : []));
    if (known.level > 0 && slotLevels.length === 0) return [];
    const choices = spellChoices(SPELLS[known.index]!, c);
    return [{ kind: 'spell', spell: known.index, name: known.name, level: known.level, slotLevels, ...(spec.range === 'self' ? {} : { feet: spec.range === 'touch' ? REACH : spec.range }), ...(choices ? { choices } : {}) }];
  });
  return [...attacks, ...spells];
}

/** Whether what the creature holds back could be let go at this enemy from where the two stand. */
export function readiedReaches(enc: Encounter, c: Combatant, foe: Combatant, held: Readied): boolean {
  if (!hostile(c, foe) || !isActive(foe) || !present(foe) || mayHarm(enc, c, foe) !== undefined || !sees(enc, c, foe)) return false;
  if (held.spell !== undefined) {
    const known = c.sheet?.spells.find((spell) => spell.index === held.spell);
    const spec = known && readiedSpec(c, known);
    if (!spec || SPELLS[known.index]!.fits?.(foe) === false) return false;
    if (spec.type === 'area') return areaReach(enc, c, spec).includes(foe);
    return (spec.range === 'touch' ? within(enc, c, foe, REACH) : rangeFeet(enc, c, foe) <= spec.range) && clearTo(enc, c, foe) && inSightFor(enc, c, foe, spec);
  }
  if (c.attacks) {
    const attack = c.attacks.find((entry) => entry.name === held.weapon);
    if (!attack) return false;
    return attack.kind === 'melee' ? inReach(enc, c, foe, attack.reach) : attack.range !== undefined && rangeFeet(enc, c, foe) <= attack.range.long && clearTo(enc, c, foe, 'missile');
  }
  if (held.weapon === 'unarmed') return inReach(enc, c, foe);
  const def = c.weapons?.find((w) => w.def.index === held.weapon && w.count > 0)?.def;
  if (!def) return false;
  if (!def.ranged && !held.thrown) return inReach(enc, c, foe, weaponReach(def.properties));
  return def.range !== undefined && ammoLeft(c, def) !== 0 && rangeFeet(enc, c, foe) <= carries(enc, def.range, def) && clearTo(enc, c, foe, 'missile');
}
