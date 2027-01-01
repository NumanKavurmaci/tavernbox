import { weaponAttack, type KnownSpell } from '../character.ts';
import { itemRef } from '../gear.ts';
import type { WeaponDef } from '../content.ts';
import { focusKinds, materialOf } from '../spell-components.ts';
import { asked, fociOf, hasPouch, keepsHandEmpty, type Asked, type CastingWay, castsFirst, fociKinds } from './casting-kit.ts';
import { grappling, profileOf, weaponDamageBonus } from './core.ts';
import { RuleError, currentId, type Combatant, type Encounter } from './types.ts';

/**
 * The hands of the spell components rule. A Shield, a held weapon, a held
 * focus and a grappled creature take a hand each; a two-handed weapon takes
 * both only while it strikes. Nobody manages them by hand: what a spell or an
 * attack needs is drawn and stowed by itself, with the one free object
 * interaction of the turn and with the weapon that each attack of the Attack
 * action lets its maker equip or unequip. Where that is not enough, the spell
 * cannot be cast. Only a character at a table with the rule has hands
 * (`CastingKit.held`), and only in a fight do they matter.
 */

/** The average of a plain roll such as "1d8". */
const averageOf = (dice: string): number => {
  const [count = '0', die] = dice.split('d');
  return die === undefined ? Number(count) || 0 : (Number(count) * (Number(die) + 1)) / 2;
};

/** Weapons that take no hand between the blows: they appear for the strike and are gone. */
const FLEETING = ['psychic-blade', 'improvised-weapon'];
/** A focus that is worn, or borne on the fabric or the Shield, and needs no hand to hold it. */
const AMULET = 'amulet';
const EMBLEM = 'emblem';

const tracked = (enc: Encounter, c: Combatant): c is Combatant & { kit: { held: string[] } } => enc.mode === 'combat' && c.kit?.held !== undefined && c.form === undefined;
const room = (enc: Encounter, c: Combatant): number => 2 - (c.hasShield ? 1 : 0) - (grappling(enc, c) ? 1 : 0);
const wantsEmpty = (c: Combatant): boolean => c.sheet !== undefined && keepsHandEmpty(c.sheet, c.settings);
const isWeapon = (c: Combatant, key: string): boolean => (c.weapons ?? []).some(({ def }) => def.index === key);

/** How many hands have nothing in them. */
export const freeHands = (enc: Encounter, c: Combatant): number => (tracked(enc, c) ? Math.max(0, room(enc, c) - c.kit.held.length) : 2);

const score = (c: Combatant, def: WeaponDef): number => {
  const profile = weaponAttack(c.sheet!, def, { shield: c.hasShield === true });
  // Whoever lives by spells holds the staff that is its focus too, however well it handles a dagger.
  const focus = castsFirst(c.sheet!) && focusKinds(itemRef(def.index)).some((kind) => fociKinds(c.sheet!).includes(kind)) ? 100 : 0;
  return averageOf(profile.damageDice) + profile.damageModifier + profile.attackBonus + focus;
};

/** The weapon a character has in hand when nothing else is said: the one it strikes hardest with. */
const usual = (c: Combatant): string | undefined =>
  (c.weapons ?? [])
    .filter(({ def, count }) => count > 0 && !FLEETING.includes(def.index) && !(c.hasShield && def.properties.includes('two-handed')))
    .map(({ def }) => ({ key: def.index, score: score(c, def) }))
    .sort((a, b) => b.score - a.score)[0]?.key;

/** The focus that whoever fights with spells first holds in one hand while the other stays empty; undefined where a Shield, or another craft, leaves no such choice. */
const castingHand = (c: Combatant): string | undefined => {
  if (c.hasShield || !c.sheet || !castsFirst(c.sheet)) return undefined;
  const foci = fociOf(c).filter((key) => key !== '');
  const weapon = usual(c);
  return weapon !== undefined && foci.includes(weapon) ? weapon : foci[0];
};

/**
 * What a character has in its hands as a fight begins. One who keeps a hand
 * empty behind a Shield has no weapon out; a spellcaster who does so holds
 * the focus and no weapon, or the first spell would fill the other hand.
 */
export function readyHands(c: Combatant): string[] {
  const focus = wantsEmpty(c) ? castingHand(c) : undefined;
  if (focus !== undefined) return [focus];
  const weapon = c.hasShield && wantsEmpty(c) ? undefined : usual(c);
  return weapon ? [weapon] : [];
}

/* ------------------------------ casting ------------------------------ */

/** One way to have what the spell needs: a hand with nothing in it, or this thing held. */
type Grip = { free: true } | { hold: string };

/** The ways the hands can serve the spell; undefined when it needs none. */
function grips(c: Combatant, need: Asked): Grip[] | undefined {
  // War Caster: the gestures are made with a weapon or a Shield in the hand.
  const gesture = need.somatic && !(c.sheet?.feats as readonly string[] | undefined)?.includes('war-caster');
  const worn: Grip[] | undefined = gesture ? [{ free: true }] : undefined;
  const parts = need.parts.filter((part) => part.kind !== 'weapon' && part.kind !== 'melee-weapon');
  if (!need.plain && parts.length === 0) return need.parts.length > 0 ? undefined : worn;
  const symbols = parts.length > 0 && parts.every((part) => part.kind === 'holy-symbol');
  // A priced component is taken in an empty hand, which makes the gestures too.
  if (parts.length > 0 && !symbols) return [{ free: true }];
  const keys = symbols ? Object.keys(c.kit?.bag ?? {}).filter((key) => (c.kit!.bag[key] ?? 0) > 0 && materialOf(key)?.kinds.includes('holy-symbol')) : fociOf(c);
  // The Shield or the tabard that bears the emblem is moved for the gestures as a held focus is.
  if (keys.includes(EMBLEM)) return undefined;
  if (keys.includes(AMULET) && !worn) return undefined;
  return [...keys.filter((key) => key !== AMULET).map((key): Grip => ({ hold: key })), ...(keys.includes(AMULET) || (need.plain && hasPouch(c)) ? [{ free: true } as const] : [])];
}

interface Move {
  stow?: string;
  draw?: string;
}

/** What has to be stowed and drawn for this grip. Of two things in hand, the one that is no weapon goes first. */
function moves(enc: Encounter, c: Combatant & { kit: { held: string[] } }, grip: Grip): Move[] | undefined {
  const { held } = c.kit;
  if ('hold' in grip && held.includes(grip.hold)) return [];
  const draw: Move[] = 'hold' in grip ? [{ draw: grip.hold }] : [];
  if (freeHands(enc, c) > 0) return draw;
  const out = held.find((key) => !isWeapon(c, key)) ?? held[0];
  return out === undefined ? undefined : [{ stow: out }, ...draw];
}

/** Whether the turn still has the time for these moves: one thing of any kind, and a weapon with an attack that used neither. */
function affords(enc: Encounter, c: Combatant, list: readonly Move[]): boolean {
  if (list.length === 0) return true;
  if (currentId(enc) !== c.id) return false;
  const others = list.filter((move) => !isWeapon(c, (move.stow ?? move.draw)!)).length;
  const free = c.turn.handled ? 0 : 1;
  return others <= free && list.length <= free + (c.turn.swap ? 1 : 0);
}

const plan = (enc: Encounter, c: Combatant, need: Asked | undefined): Move[] | undefined => {
  if (!need || !tracked(enc, c)) return [];
  const ways = grips(c, need);
  if (!ways) return [];
  return ways
    .flatMap((grip) => { const list = moves(enc, c, grip); return list && affords(enc, c, list) ? [list] : []; })
    .sort((a, b) => a.length - b.length)[0];
};

type Spell = Pick<KnownSpell, 'source' | 'name'> & { index?: string; again?: true };

/** A hand is empty, and what the spell needs in it is still in the pack: the turn has no time left to take it out. */
export const focusStowed = (enc: Encounter, c: Combatant): boolean => freeHands(enc, c) > 0;

/** Why the character's hands do not let it cast the spell, if they do not. */
export function handsTaken(enc: Encounter, c: Combatant, spell: Spell, way: CastingWay = {}): RuleError | undefined {
  if (plan(enc, c, asked(c, spell, way))) return undefined;
  return new RuleError('no-hand', focusStowed(enc, c) ? `${spell.name} needs a Spellcasting Focus in hand, and ${c.name} has no time left this turn to take it out` : `${spell.name} needs a free hand, and both hands of ${c.name} are taken`);
}

function pay(c: Combatant, move: Move): void {
  if (isWeapon(c, (move.stow ?? move.draw)!) && c.turn.swap) delete c.turn.swap;
  else c.turn.handled = true;
}

/** Stows and draws what the casting takes. */
export function handsFor(enc: Encounter, c: Combatant, spell: Spell, way: CastingWay = {}): void {
  if (!tracked(enc, c)) return;
  for (const move of plan(enc, c, asked(c, spell, way)) ?? []) {
    pay(c, move);
    c.kit.held = move.stow !== undefined ? c.kit.held.filter((key) => key !== move.stow) : [...c.kit.held, move.draw!];
  }
}

/* ------------------------------ weapons ------------------------------ */

/**
 * Whether both hands are free for a Versatile weapon and it hits harder in
 * them: then a strike nobody chose the grip of is made that way. It never is
 * behind a Shield, with somebody grappled, or with something else in hand;
 * and Dueling can make one hand the better choice.
 */
export function bothHands(enc: Encounter, c: Combatant, def: WeaponDef | undefined): boolean {
  if (!def?.versatileDice || !c.sheet || c.hasShield || grappling(enc, c)) return false;
  if (tracked(enc, c) && c.kit.held.some((key) => key !== def.index)) return false;
  const worth = (twoHanded: boolean): number => averageOf(profileOf(c, def, twoHanded).damageDice) + weaponDamageBonus(c, def, { melee: true, twoHanded, extra: false, attackAction: true });
  return worth(true) > worth(false);
}

/** Lets go of what the hands have no room for: things that are no weapon first, `keep` last. */
function trim(c: Combatant & { kit: { held: string[] } }, most: number, keep?: string): number {
  let gone = 0;
  while (c.kit.held.length > most) {
    const out = c.kit.held.find((key) => key !== keep && !isWeapon(c, key)) ?? c.kit.held.find((key) => key !== keep) ?? keep!;
    c.kit.held = c.kit.held.filter((key) => key !== out);
    gone += 1;
  }
  return gone;
}

/**
 * A weapon is struck with: it is in hand from now on, and with both hands on
 * it nothing else is. An attack is never refused for what the hands hold: the
 * weapon comes out with it. `action`: it is an attack of the Attack action,
 * which lets a weapon be equipped or unequipped; one that needed no such
 * thing leaves it for a spell that follows.
 */
export function wield(enc: Encounter, c: Combatant, def: WeaponDef | undefined, how: { twoHanded: boolean; thrown: boolean; action: boolean }): void {
  if (!def || !tracked(enc, c) || FLEETING.includes(def.index)) return;
  const drawn = !c.kit.held.includes(def.index);
  if (drawn) c.kit.held = [...c.kit.held, def.index];
  const gone = trim(c, how.twoHanded ? 1 : Math.max(1, room(enc, c)), def.index);
  if (currentId(enc) === c.id) {
    const changes = (drawn ? 1 : 0) + gone;
    if (changes === 0 && how.action) c.turn.swap = true;
    if (changes > (how.action ? 1 : 0)) c.turn.handled = true;
  }
  c.kit.last = def.index;
  if (how.thrown) c.kit.held = c.kit.held.filter((key) => key !== def.index);
}

/** A strike made on the spot, outside the character's own turn, is made with what is in hand; `true` for a weapon that is. */
export function inHand(c: Combatant, def: WeaponDef): boolean {
  const held = c.kit?.held;
  if (!held || c.form || FLEETING.includes(def.index)) return true;
  // A two-handed weapon strikes only while the other hand is free for it.
  return held.includes(def.index) && !(def.properties.includes('two-handed') && held.length > 1);
}

/** The creature took hold of someone, or a Shield came up: what no longer fits is let go of. */
export function settleHands(enc: Encounter, c: Combatant): void {
  if (tracked(enc, c)) trim(c, Math.max(0, room(enc, c)));
}

/** A Shield on one arm and a creature in the other hand: a weapon can be struck with only once the creature is let go of. */
export const noHandToSpare = (enc: Encounter, c: Combatant, def: WeaponDef | undefined): boolean => def !== undefined && !FLEETING.includes(def.index) && tracked(enc, c) && room(enc, c) < 1;

/** Whoever falls Unconscious drops what it holds. */
export function dropHeld(c: Combatant): void {
  if (c.kit?.held) c.kit.held = [];
}

/**
 * The turn is over: with the object interaction it has left, the character
 * takes its weapon in hand again, or keeps a hand empty where its player
 * wants it so (a Reaction spell is cast with an empty hand, an Opportunity
 * Attack made with a weapon).
 */
export function endHands(enc: Encounter, c: Combatant): void {
  // Whoever lies there Unconscious takes nothing up.
  if (!tracked(enc, c) || !c.sheet || c.conditions.some((state) => state.id === 'unconscious')) return;
  // A weapon held back with the Ready action stays in hand, whatever the player wants otherwise.
  if (c.readied?.weapon !== undefined && c.kit.held.includes(c.readied.weapon)) return;
  if (wantsEmpty(c)) {
    if (freeHands(enc, c) > 0 || (c.turn.handled && !c.turn.swap)) return;
    // The spellcaster keeps the focus: put away, it would fill the hand again with the next spell.
    const focus = castingHand(c);
    const out = (focus !== undefined && c.kit.held.includes(focus) ? c.kit.held.find((key) => key !== focus) : undefined) ?? c.kit.held.find((key) => !isWeapon(c, key)) ?? c.kit.held[0];
    if (out === undefined || (c.turn.handled && !isWeapon(c, out))) return;
    pay(c, { stow: out });
    c.kit.held = c.kit.held.filter((key) => key !== out);
    return;
  }
  if (c.kit.held.some((key) => isWeapon(c, key)) || (c.turn.handled && !c.turn.swap) || freeHands(enc, c) < 1) return;
  const weapon = c.kit.last && isWeapon(c, c.kit.last) && !(c.hasShield && (c.weapons ?? []).some(({ def }) => def.index === c.kit.last && def.properties.includes('two-handed'))) ? c.kit.last : usual(c);
  if (weapon === undefined) return;
  pay(c, { draw: weapon });
  c.kit.held = [...c.kit.held, weapon];
}

/** What a character has in its hands, for the screen. */
export interface HandsView {
  /** The keys of the things held; '' for one a feature gives (a Book of Shadows, a Star Map). */
  held: string[];
  shield?: true;
  /** It holds someone in a grapple. */
  grapple?: true;
  free: number;
  /** The free object interaction of the turn is spent. */
  handled?: true;
  /** For whoever casts: whether the player wants a hand empty at the end of the turn. */
  empty?: boolean;
}

export const handsView = (enc: Encounter, c: Combatant): HandsView | undefined =>
  tracked(enc, c) ? { held: [...c.kit.held], ...(c.hasShield ? { shield: true as const } : {}), ...(grappling(enc, c) ? { grapple: true as const } : {}), free: freeHands(enc, c), ...(c.turn.handled ? { handled: true as const } : {}), ...(c.sheet?.spells.some((spell) => spell.source !== 'item') ? { empty: wantsEmpty(c) } : {}) } : undefined;
