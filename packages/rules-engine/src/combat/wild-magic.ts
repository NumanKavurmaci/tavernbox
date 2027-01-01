import { addCondition, addEffect, all, applyDamage, forOneMinute, hasFeature, heal, hostile, isActive, oncePerTurn, resource, rollDamage, untilEndOfNextTurn, type Ctx } from './core.ts';
import { within } from './space.ts';
import type { Combatant } from './types.ts';

/** The Wild Magic Surge table: one entry for every four faces of the d100, in the table's order. */
export const WILD_SURGES = [
  'roll-each-turn',
  'friendly-creature',
  'regain-each-turn',
  'harder-saves',
  'odd-effect',
  'quick-spells',
  'astral-trip',
  'maximum-damage',
  'resist-all',
  'potted-plant',
  'blink-steps',
  'group-invisibility',
  'spectral-shield',
  'extra-action',
  'random-spell',
  'burning-touch',
  'reincarnate',
  'sudden-fear',
  'teleport',
  'random-poison',
  'blinding-glow',
  'life-drain',
  'lightning-strike',
  'piercing-weakness',
  'lucky-restoration',
] as const;
export type WildSurge = (typeof WILD_SURGES)[number];

/** Tamed Surge: the entries a Sorcerer can call, every one but the last. */
export const TAMED_SURGES: readonly WildSurge[] = WILD_SURGES.slice(0, -1);

/** The table entry a d100 roll lands on. */
export const wildSurge = (roll: number): WildSurge => WILD_SURGES[Math.min(WILD_SURGES.length - 1, Math.floor((Math.max(1, roll) - 1) / 4))]!;

/** Up to three enemies within 30 feet of the Sorcerer, the weakest first. */
const nearbyFoes = (ctx: Ctx, sorcerer: Combatant): Combatant[] =>
  all(ctx.enc)
    .filter((c) => hostile(sorcerer, c) && isActive(c) && within(ctx.enc, c, sorcerer, 30))
    .sort((a, b) => a.hp - b.hp)
    .slice(0, 3);

/** Each of them takes the dice; returns the damage dealt in all. */
function lash(ctx: Ctx, sorcerer: Combatant, dice: string, type: 'necrotic' | 'lightning'): number {
  let dealt = 0;
  for (const target of nearbyFoes(ctx, sorcerer)) {
    dealt += applyDamage(ctx, target, [rollDamage(ctx, { dice, type, label: 'Wild Magic Surge' })], { source: 'Wild Magic Surge', sourceId: sorcerer.id });
  }
  return dealt;
}

/**
 * The surges the engine plays out itself. The others are in the log for the
 * Game Master to tell: they change the story more than the numbers.
 */
const SURGE_EFFECTS: Partial<Record<WildSurge, (ctx: Ctx, sorcerer: Combatant) => void>> = {
  'resist-all': (ctx, sorcerer) => addEffect(ctx, sorcerer, { id: 'surge-resistance', sourceId: sorcerer.id, until: forOneMinute(sorcerer) }),
  'spectral-shield': (ctx, sorcerer) => addEffect(ctx, sorcerer, { id: 'surge-shield', sourceId: sorcerer.id, until: forOneMinute(sorcerer) }),
  'extra-action': (ctx, sorcerer) => {
    if (ctx.enc.mode === 'combat') sorcerer.turn.actions += 1;
  },
  'sudden-fear': (ctx, sorcerer) => void addCondition(ctx, sorcerer, { id: 'frightened', source: 'wild-magic-surge', until: untilEndOfNextTurn(ctx, sorcerer) }),
  'life-drain': (ctx, sorcerer) => {
    const drained = lash(ctx, sorcerer, '1d10', 'necrotic');
    if (drained > 0) heal(ctx, sorcerer, drained, { source: 'Wild Magic Surge', sourceId: sorcerer.id });
  },
  'lightning-strike': (ctx, sorcerer) => void lash(ctx, sorcerer, '4d10', 'lightning'),
};

export const PLAYED_SURGES = Object.keys(SURGE_EFFECTS) as WildSurge[];

/** How welcome a surge is: one the engine plays out for the Sorcerer, one the Game Master tells, or the one that frightens it. */
const welcome = (roll: number): number => (wildSurge(roll) === 'sudden-fear' ? 0 : SURGE_EFFECTS[wildSurge(roll)] ? 2 : 1);
const better = (a: number, b: number): number => (welcome(b) > welcome(a) ? b : a);

/**
 * Wild Magic Surge, right after a Sorcerer spell cast with a spell slot: once
 * per turn a d20, and a roll on the table on a 20. A Sorcerer who has spent
 * Tides of Chaos rolls on the table without the d20 and has Tides of Chaos back.
 */
export function wildMagicSurge(ctx: Ctx, sorcerer: Combatant, tamed?: WildSurge): void {
  if (!hasFeature(sorcerer, 'wild-magic-surge') || !isActive(sorcerer)) return;
  // Tamed Surge: the entry the Sorcerer chose, in place of any roll.
  if (tamed) {
    sorcerer.resources!['tamed-surge'] = 0;
    ctx.events.push({ type: 'feature', combatantId: sorcerer.id, feature: 'tamed-surge', targets: [], roll: WILD_SURGES.indexOf(tamed) * 4 + 1 });
    return void SURGE_EFFECTS[tamed]?.(ctx, sorcerer);
  }
  const owed = hasFeature(sorcerer, 'tides-of-chaos') && resource(sorcerer, 'tides-of-chaos') < 1;
  if (owed) sorcerer.resources!['tides-of-chaos'] = 1;
  else if (!oncePerTurn(sorcerer, 'wild-magic-surge') || ctx.rng.die(20) < 20) return;
  const first = ctx.rng.die(100);
  // Controlled Chaos: two rolls on the table, and the one that serves the Sorcerer better.
  const roll = hasFeature(sorcerer, 'controlled-chaos') ? better(first, ctx.rng.die(100)) : first;
  ctx.events.push({ type: 'feature', combatantId: sorcerer.id, feature: 'wild-magic-surge', targets: [], roll });
  SURGE_EFFECTS[wildSurge(roll)]?.(ctx, sorcerer);
}
