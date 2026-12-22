import type { CharacterBuild } from '@dnd/shared';
import { CharacterBuildSchema } from '@dnd/shared';
import type { CreationData, Draft } from './api.ts';

export type Ability = keyof CharacterBuild['baseAbilities'];
export type AbilityMethod = CharacterBuild['abilityMethod'];

export const ABILITY_IDS = Object.keys(CharacterBuildSchema.shape.baseAbilities.shape) as Ability[];
export const ABILITY_METHODS = CharacterBuildSchema.shape.abilityMethod.options;

/**
 * Scores while they are being handed out. Standard Array and rolled scores are a pool
 * of numbers, each given to one ability; Point Buy raises each ability on its own.
 */
export interface AbilityState {
  method: AbilityMethod;
  pool: number[];
  /** For each ability, the position in the pool it took. */
  picks: Record<Ability, number | null>;
  bought: Record<Ability, number>;
}

const each = <T>(value: (ability: Ability) => T) =>
  Object.fromEntries(ABILITY_IDS.map((ability) => [ability, value(ability)])) as Record<Ability, T>;

export function lowestScore(data: CreationData): number {
  return Math.min(...Object.keys(data.pointBuy.cost).map(Number));
}

export function startAbilities(data: CreationData, method: AbilityMethod, pool?: number[]): AbilityState {
  return {
    method,
    pool: pool ?? (method === 'standard-array' ? [...data.standardArray] : []),
    picks: each(() => null),
    bought: each(() => lowestScore(data)),
  };
}

/** Picks up the scores of a finished build, to go on editing it. */
export function abilitiesOf(data: CreationData, build: Draft): AbilityState {
  const method = build.abilityMethod ?? 'standard-array';
  const base = build.baseAbilities;
  if (!base) return startAbilities(data, method);
  if (method === 'point-buy') return { ...startAbilities(data, method), bought: { ...base } };
  const pool = method === 'standard-array' ? [...data.standardArray] : ABILITY_IDS.map((ability) => base[ability]);
  const free = pool.map((_, position) => position);
  const picks = each<number | null>((ability) => {
    const at = free.findIndex((position) => pool[position] === base[ability]);
    return at < 0 ? null : (free.splice(at, 1)[0] ?? null);
  });
  return { ...startAbilities(data, method), pool, picks };
}

/** The scores as the build carries them, once every ability has one. */
export function baseScores(state: AbilityState): CharacterBuild['baseAbilities'] | undefined {
  if (state.method === 'point-buy') return state.bought;
  const scores = each((ability) => {
    const position = state.picks[ability];
    return position === null ? undefined : state.pool[position];
  });
  return ABILITY_IDS.every((ability) => scores[ability] !== undefined)
    ? (scores as CharacterBuild['baseAbilities'])
    : undefined;
}

export function pointsLeft(data: CreationData, state: AbilityState): number {
  const spent = ABILITY_IDS.reduce((total, ability) => total + (data.pointBuy.cost[String(state.bought[ability])] ?? 0), 0);
  return data.pointBuy.budget - spent;
}

export type Scores = Record<Ability, number>;
export type AbilityIncreases = CharacterBuild['backgroundIncreases'];

/** Scores that suit a class: those of the ready-made character the server offers for it. */
export function recommendedScores(data: CreationData, classId: string | undefined): Scores | undefined {
  return data.pregens.find((pregen) => pregen.build.classId === classId)?.build.baseAbilities;
}

const ranked = (scores: Scores) => [...ABILITY_IDS].sort((a, b) => scores[b] - scores[a]);

/** The ability the class leans on most. */
export function mainAbility(scores: Scores | undefined): Ability | undefined {
  return scores && ranked(scores)[0];
}

/**
 * Hands out the scores the way the class wants them: the same numbers, or the best of the pool in
 * the same order. Without a class yet, a pool goes to the abilities from the top down.
 */
export function applyRecommended(state: AbilityState, scores: Scores | undefined): AbilityState {
  if (state.method === 'point-buy') return scores ? { ...state, bought: { ...scores } } : state;
  const best = state.pool.map((_, position) => position).sort((a, b) => (state.pool[b] ?? 0) - (state.pool[a] ?? 0));
  const order = scores ? ranked(scores) : ABILITY_IDS;
  return { ...state, picks: each((ability) => best[order.indexOf(ability)] ?? null) };
}

/** +2 on the most useful ability the background can raise and +1 on the next. */
export function recommendedIncreases(allowed: readonly string[], scores: Scores): AbilityIncreases {
  const [first, second] = ranked(scores).filter((ability) => allowed.includes(ability));
  return { ...(first && { [first]: 2 }), ...(second && { [second]: 1 }) };
}

/** Whether these increases can still grow into one +2 and one +1, or three +1. */
function fits(increases: AbilityIncreases): boolean {
  const amounts = Object.values(increases);
  const twos = amounts.filter((amount) => amount === 2).length;
  const ones = amounts.filter((amount) => amount === 1).length;
  return twos === 0 ? ones <= 3 : twos === 1 && ones <= 1;
}

/** Ticks or clears one box of the "+2" and "+1" columns; null when the rest leaves no room for it. */
export function toggleIncrease(increases: AbilityIncreases, ability: Ability, amount: 1 | 2): AbilityIncreases | null {
  const next = { ...increases, [ability]: increases[ability] === amount ? 0 : amount };
  return fits(next) ? next : null;
}

/** Gives an ability a number from the pool; the ability that had it takes the old one in return. */
export function swapPick(state: AbilityState, ability: Ability, position: number): AbilityState {
  const holder = ABILITY_IDS.find((other) => state.picks[other] === position);
  return { ...state, picks: { ...state.picks, ...(holder && { [holder]: state.picks[ability] }), [ability]: position } };
}
