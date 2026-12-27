import { abilityModifier } from '../abilities.ts';
import type { ConditionId, Sense } from '../content.ts';
import { coverOf, distanceFeet, elsewhere, hostile, inHazard, lightFeet, lightFeetTo, lightPlace, screened, veilsOn } from './space.ts';
import { INCAPACITATING, LIGHTS, type Combatant, type EffectId, type Encounter, type Hazard, type Light, type LightSource, type PlacedLight } from './types.ts';
import type { Cell } from './grid.ts';

/**
 * Who sees whom, and where there is shadow. Every rule that asks "can A see
 * B", "is B hidden", "is there dim light here" asks this file, as every rule
 * about place asks space.ts: light, Darkvision and fog come to live here
 * without a caller changing.
 *
 * As it stands: a creature is out of sight when it is Invisible (one that
 * hides has the same condition, for its enemies) or Heavily Obscured, and
 * nothing outlines it.
 * A place has one light (`Encounter.light`), and where that is not Bright
 * Light the lights that burn in it (`Encounter.lights`) push it back as far
 * as they shine. Darkness obscures heavily, Dim Light lightly, and Darkvision
 * makes each one step better as far as it reaches. Fog and the Darkness of a
 * spell (`Hazard.veil`) hide whoever stands in them, and hide everything from
 * whoever stands in them: the light of the place and Darkvision do nothing
 * about either. Blindsight makes out whatever is within its reach; Truesight
 * does the same for all but fog. Devil's Sight sees in any Darkness as in
 * Bright Light, a devil's Darkvision reaches into the Darkness of a spell, and
 * Umbral Sight hides a Gloom Stalker in the dark from Darkvision.
 * A Blinded viewer sees nothing, and nobody sees through Total Cover. A
 * creature hides where no enemy has it in plain sight (`canHideAt`), and stays
 * hidden until it gives itself away, is found, or stands in plain sight.
 */

const has = (c: Combatant, id: ConditionId): boolean => c.conditions.some((state) => state.id === id);
const under = (c: Combatant, id: EffectId): boolean => c.effects.some((state) => state.id === id);

/** Faerie Fire, or a light fixed on the creature, shows where it is whether it is Invisible or not. */
const outlined = (c: Combatant): boolean => under(c, 'faerie-fire') || under(c, 'shining-smite') || under(c, 'lit');

/** The senses a spell lends for as long as its effect lasts: Darkvision, True Seeing. */
const LENT_SENSES: Partial<Record<EffectId, Partial<Record<Sense, number>>>> = {
  darkvision: { darkvision: 150 },
  'true-seeing': { truesight: 120 },
  stonecunning: { tremorsense: 60 },
};

/** How far one of the creature's special senses reaches, in feet: its own, or what a spell lends it. */
export const senseFeet = (c: Combatant, sense: Sense): number =>
  Math.max(c.senses?.[sense] ?? 0, ...c.effects.map((state) => LENT_SENSES[state.id]?.[sense] ?? 0));

/** One of the viewer's special senses reaches the target. */
const reaches = (enc: Encounter, viewer: Combatant, target: Combatant, sense: Sense): boolean => {
  const feet = senseFeet(viewer, sense);
  return feet > 0 && distanceFeet(enc, viewer, target) <= feet;
};

/** Revelation in Flesh, See the Invisible: within 60 feet. */
const fleshSees = (enc: Encounter, viewer: Combatant, target: Combatant): boolean =>
  viewer.effects.some((state) => state.id === 'revelation-in-flesh' && (state.choice?.split(',').includes('see') ?? false)) && distanceFeet(enc, viewer, target) <= 60;

/** Made Invisible by a spell or a potion, and not for this viewer: See Invisibility and Truesight see such a creature as if it were not. */
const invisibleTo = (enc: Encounter, viewer: Combatant, target: Combatant): boolean =>
  target.conditions.some((state) => state.id === 'invisible' && state.source !== 'hidden') && !under(viewer, 'see-invisibility') && !reaches(enc, viewer, target, 'truesight') && !fleshSees(enc, viewer, target);

/** Hiding from this viewer. A creature that hides, hides from its enemies: its own side knows where it went. */
const hidingFrom = (viewer: Combatant, target: Combatant): boolean => hostile(viewer, target) && isHidden(target);

/**
 * The light somewhere in the fight: that of the place, or better where a
 * light that burns in it reaches. `feetFrom` says how far that somewhere is
 * from a light.
 */
function lightBy(enc: Encounter, feetFrom: (source: LightSource) => number): Light {
  let light: Light = enc.light ?? 'bright';
  if (light === 'bright') return light;
  for (const source of enc.lights ?? []) {
    const feet = feetFrom(source);
    if (source.bright > 0 && feet <= source.bright) return 'bright';
    if (feet <= source.bright + source.dim) light = 'dim';
  }
  return light;
}

/** The light where a creature stands. */
export const lightAt = (enc: Encounter, c: Combatant): Light => lightBy(enc, (source) => lightFeetTo(enc, source, c));

/**
 * The light on every square of the map, for the screen: one string for each
 * row and one digit for each square, 0 for Bright Light, 1 for Dim Light and
 * 2 for Darkness (the place of each in `LIGHTS`). Undefined where the place is
 * in Bright Light. What a spell veils (fog, its Darkness) is among the lasting
 * areas and not in here.
 */
export function lightRows(enc: Encounter): string[] | undefined {
  const { board } = enc;
  if (!board || !enc.light) return undefined;
  return Array.from({ length: board.height }, (_, y) =>
    Array.from({ length: board.width }, (_, x) => LIGHTS.indexOf(lightBy(enc, (source) => lightFeet(enc, source, { x, y })))).join(''),
  );
}

/** How far a Warlock's Devil's Sight sees, in feet. */
const DEVILS_SIGHT = 120;

/** Devil's Sight: as far as it reaches the Warlock sees in Dim Light and Darkness, a spell's too, as in Bright Light. */
const devilsSight = (enc: Encounter, viewer: Combatant, target: Combatant): boolean =>
  viewer.sheet?.invocations.some((entry) => entry.id === 'devils-sight') === true && distanceFeet(enc, viewer, target) <= DEVILS_SIGHT;

/** The features that see in the Darkness their own spell made. */
const OWN_DARKNESS: readonly string[] = ['shadow-arts', 'power-of-shadow'];

/**
 * This viewer sees in the Darkness a spell made: with Truesight or Devil's
 * Sight, with the Darkvision of a devil, or because the Darkness is its own
 * and its feature sees in that (Shadow Arts, the Eyes of the Dark of Power of
 * Shadow).
 */
const seesIn = (enc: Encounter, viewer: Combatant, target: Combatant, darkness: Hazard): boolean =>
  reaches(enc, viewer, target, 'truesight') ||
  devilsSight(enc, viewer, target) ||
  (viewer.passives?.unimpeded === true && reaches(enc, viewer, target, 'darkvision')) ||
  (darkness.casterId === viewer.id && viewer.sheet?.features.some((feature) => OWN_DARKNESS.includes(feature)) === true);

/**
 * The fog or the spell-made Darkness that lies between two creatures: either
 * of them stands in it. No light and no Darkvision gets through.
 */
function veilBetween(enc: Encounter, viewer: Combatant, target: Combatant): 'fog' | 'darkness' | undefined {
  for (const hazard of enc.hazards ?? []) {
    if ((hazard.veil !== 'fog' && hazard.veil !== 'darkness') || !(inHazard(target, hazard) || inHazard(viewer, hazard))) continue;
    if (hazard.veil === 'fog' || !seesIn(enc, viewer, target, hazard)) return hazard.veil;
  }
  return undefined;
}

export type Obscurity = 'none' | 'lightly' | 'heavily';
const OBSCURED: Record<Light, Obscurity> = { bright: 'none', dim: 'lightly', dark: 'heavily' };
/** What Darkvision makes of the light within its reach: Darkness as Dim Light, Dim Light as Bright Light. */
const BY_DARKVISION: Record<Light, Light> = { bright: 'bright', dim: 'bright', dark: 'dim' };

/** How hard the place where the target stands is to see into, for this viewer's eyes. Blindsight is not asked here. */
export function obscuredAt(enc: Encounter, viewer: Combatant, target: Combatant): Obscurity {
  if (veilBetween(enc, viewer, target)) return 'heavily';
  if (reaches(enc, viewer, target, 'truesight') || devilsSight(enc, viewer, target)) return 'none';
  const light = lightAt(enc, target);
  return OBSCURED[reaches(enc, viewer, target, 'darkvision') ? BY_DARKVISION[light] : light];
}

/**
 * Umbral Sight: in Darkness a Gloom Stalker is Invisible to whoever makes it
 * out by Darkvision alone. Where the target stands in the dark and the viewer
 * still finds it only Lightly Obscured, Darkvision is what shows it.
 */
const umbral = (enc: Encounter, viewer: Combatant, target: Combatant): boolean =>
  target.sheet?.features.includes('umbral-sight') === true && lightAt(enc, target) === 'dark' && obscuredAt(enc, viewer, target) === 'lightly';

/** The viewer's eyes make nothing out where the target stands. */
const murky = (enc: Encounter, viewer: Combatant, target: Combatant): boolean => obscuredAt(enc, viewer, target) === 'heavily' || umbral(enc, viewer, target);

/**
 * The target cannot be made out from where the viewer stands: it is Invisible
 * or Heavily Obscured, nothing outlines it, and no sense of the viewer's gets
 * past that. Attack rolls read this for the unseen attacker and the unseen
 * target; a viewer's own blindness is the Blinded condition's rule.
 */
export function concealedFrom(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  if (reaches(enc, viewer, target, 'blindsight')) return false;
  // What outlines a creature shows through neither fog nor a spell's Darkness.
  const murk = murky(enc, viewer, target);
  if (outlined(target)) return murk && veilBetween(enc, viewer, target) !== undefined;
  return murk || hidingFrom(viewer, target) || invisibleTo(enc, viewer, target);
}

/** Whether the viewer sees the target: "a creature you can see". */
export function sees(enc: Encounter, viewer: Combatant, target: Combatant): boolean {
  if (viewer.id === target.id) return true;
  if (coverOf(enc, viewer, target, 'sight') === 'total') return false;
  if (has(viewer, 'blinded') && !reaches(enc, viewer, target, 'blindsight')) return false;
  return !concealedFrom(enc, viewer, target);
}

/** The features used on "a creature you can see", by the kind of creature that is asked of: anyone, or an enemy. */
const NEEDS_SIGHT: Readonly<Record<string, 'any' | 'enemy'>> = {
  'divine-spark': 'any',
  'vow-of-enmity': 'any',
  'natures-wrath': 'any',
  'abjure-foes': 'any',
  'beguiling-magic': 'any',
  'healing-light': 'any',
  'bastion-of-law': 'any',
  'bulwark-of-force': 'any',
  'wrath-of-the-sea': 'enemy',
};

/** The feature can be used on this creature as far as seeing it goes. */
export function inSightOfFeature(enc: Encounter, actor: Combatant, feature: string, target: Combatant): boolean {
  const asks = NEEDS_SIGHT[feature];
  return asks === undefined || (asks === 'enemy' && actor.side === target.side) || sees(enc, actor, target);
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
  Object.values(enc.combatants).filter((foe) => hostile(foe, c) && !foe.dead && foe.hp > 0 && !elsewhere(foe) && !foe.conditions.some((state) => INCAPACITATING.includes(state.id)));

/** The enemies of a creature that are hiding somewhere a search could find them. */
export const sought = (enc: Encounter, c: Combatant): Combatant[] => Object.values(enc.combatants).filter((foe) => hostile(foe, c) && !foe.dead && !elsewhere(foe) && stealthOf(foe) !== undefined);

/**
 * The viewer has the creature in plain sight, were it not hiding: less than
 * Three-Quarters Cover between them, and neither Darkness nor a spell of
 * invisibility in the way. Blindsight and Truesight need only a clear path;
 * Tremorsense feels whoever hides within its reach.
 */
function inPlainSight(enc: Encounter, viewer: Combatant, c: Combatant): boolean {
  const cover = coverOf(enc, viewer, c, 'sight');
  if (cover === 'total') return false;
  if (reaches(enc, viewer, c, 'blindsight') || reaches(enc, viewer, c, 'tremorsense')) return true;
  if (cover === 'three-quarters' || has(viewer, 'blinded')) return false;
  // Naturally Stealthy: a Halfling hides behind a creature a size larger than itself.
  if (c.sheet?.traits.includes('naturally-stealthy') && screened(enc, viewer, c)) return false;
  const murk = murky(enc, viewer, c);
  if (outlined(c)) return !(murk && veilBetween(enc, viewer, c) !== undefined);
  return !murk && !invisibleTo(enc, viewer, c);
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
export const dimTo = (enc: Encounter, viewer: Combatant, target: Combatant): boolean => !reaches(enc, viewer, target, 'blindsight') && obscuredAt(enc, viewer, target) === 'lightly';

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

/** The lights that burn in the fight, each where it is now. */
export const placedLights = (enc: Encounter): PlacedLight[] =>
  (enc.lights ?? []).flatMap((light) => {
    const at = lightPlace(enc, light);
    const { source, name, bright, dim, carriedBy } = light;
    return at ? [{ source, name, bright, dim, at: { ...at }, ...(carriedBy !== undefined ? { carriedBy } : {}) }] : [];
  });

/**
 * None of its enemies that are there and awake can make the creature out: it
 * hides, is Invisible, or stands in a dark or a fog none of them sees into.
 * Where it is, they can only guess. A wall is not asked, nor a watcher's own
 * blindness: what went behind a wall they saw go, and a blinded one still
 * hears. Tremorsense feels where it stands.
 */
export function outOfSight(enc: Encounter, c: Combatant): boolean {
  const eyes = watchers(enc, c);
  return eyes.length > 0 && eyes.every((foe) => concealedFrom(enc, foe, c) && !reaches(enc, foe, c, 'tremorsense'));
}

/** In sunlight: in the Bright Light of a Daylight spell, and in no Darkness a spell made. */
export const inSunlight = (enc: Encounter, c: Combatant): boolean =>
  (enc.lights ?? []).some((light) => light.sun === true && lightFeetTo(enc, light, c) <= light.bright) && veilsOn(enc, c, 'darkness').length === 0;

const SUNLIGHT = { sensitivity: 'Sunlight Sensitivity', weakness: 'Sunlight Weakness' } as const;

/**
 * What sunlight does to the creature that stands in it now, by the name of
 * its trait: Disadvantage on attack rolls and ability checks (Sunlight
 * Sensitivity), and on saving throws too (Sunlight Weakness).
 */
export const sunstruck = (enc: Encounter, c: Combatant): (typeof SUNLIGHT)[keyof typeof SUNLIGHT] | undefined =>
  c.passives?.sunlight && inSunlight(enc, c) ? SUNLIGHT[c.passives.sunlight] : undefined;

/** The enemy whose Passive Perception a Stealth total does not reach: it has noticed the creature that tried to hide. */
export const noticedBy = (enc: Encounter, c: Combatant, stealth: number): Combatant | undefined => watchers(enc, c).find((foe) => passivePerception(enc, foe, c) > stealth);

/** What Pass without Trace adds to a Dexterity (Stealth) check. */
export const PASS_WITHOUT_TRACE = 10;
const TRACELESS_FEET = 30;

/** The creature is within 30 feet of a friend who holds Pass without Trace, or holds it itself. */
export const veiledSteps = (enc: Encounter, c: Combatant): boolean =>
  Object.values(enc.combatants).some((friend) => friend.side === c.side && !friend.dead && !elsewhere(friend) && under(friend, 'pass-without-trace') && distanceFeet(enc, friend, c) <= TRACELESS_FEET);

/**
 * The creature stands in Dim Light or Darkness: where there is cover to hide
 * behind there is shadow too, the Darkness of a spell is as good as any, and
 * between fights nobody asks.
 */
export function inShadow(enc: Encounter, c: Combatant): boolean {
  return enc.mode !== 'combat' || enc.canHide || lightAt(enc, c) !== 'bright' || veilsOn(enc, c, 'darkness').length > 0;
}

/** The same of a square the creature might stand on: where Shadow Step and Shadow Walk may end. */
export const shadowAt = (enc: Encounter, c: Combatant, at: Cell): boolean => inShadow(enc, { ...c, at });

/** What a teleport that ends in shadow adds to its reach: the dark squares, where not every one is. */
export function darkSquares(enc: Encounter, c: Combatant, feet: number): { dark: true; only?: Cell[] } {
  if (enc.canHide || !enc.board || !c.at) return { dark: true };
  const [reach, only]: [number, Cell[]] = [Math.floor(feet / 5), []];
  for (let y = Math.max(0, c.at.y - reach); y <= Math.min(enc.board.height - 1, c.at.y + reach); y++) {
    for (let x = Math.max(0, c.at.x - reach); x <= Math.min(enc.board.width - 1, c.at.x + reach); x++) if (shadowAt(enc, c, { x, y })) only.push({ x, y });
  }
  return { dark: true, only };
}
