import { PRACTICE_LIGHTS, PRACTICE_THEMES, PracticeSetupSchema, type PracticeOptions, type PracticeSetup } from '@dnd/shared';
import { t } from '../i18n.ts';

export const THEME_NAMES: Readonly<Record<PracticeSetup['theme'], string>> = {
  grass: t('Çayır'),
  stone: t('Taş ve mağara'),
  wood: t('Ahşap zemin'),
  city: t('Şehir'),
  swamp: t('Bataklık'),
  sand: t('Kum'),
  snow: t('Kar'),
  lava: t('Lav'),
  sea: t('Deniz üstü'),
  deep: t('Deniz dibi'),
};
export const LIGHT_NAMES: Readonly<Record<PracticeSetup['light'], string>> = { bright: t('Aydınlık'), dim: t('Loş'), dark: t('Karanlık') };

export const THEMES = PRACTICE_THEMES;
export const LIGHTS = PRACTICE_LIGHTS;

/** One of each role against a handful of goblins: a fight that is ready to start. */
const FIRST: PracticeSetup = {
  heroes: [{ ready: 'lira' }, { ready: 'doran' }, { ready: 'maren' }, { ready: 'tavi' }],
  level: 3,
  monsters: [{ monster: 'goblin-warrior', count: 4 }, { monster: 'ogre', count: 1 }],
  theme: 'grass',
  light: 'bright',
};

const KEY = 'dnd.practice';

/** The fight this browser drew up last, without what the server no longer has. */
export function lastSetup(options: PracticeOptions): PracticeSetup {
  let kept: PracticeSetup = FIRST;
  try {
    const parsed = PracticeSetupSchema.safeParse(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    if (parsed.success) kept = parsed.data;
  } catch {
    // Private browsing: every visit starts from the first setup.
  }
  const mayFight = new Set([...options.heroes.map(({ id }) => id), ...options.characters.filter(({ dead }) => !dead).map(({ id }) => id)]);
  const known = new Set(options.monsters.map(({ index }) => index));
  return {
    ...kept,
    level: Math.min(kept.level, options.maxLevel),
    heroes: kept.heroes.filter((hero) => mayFight.has('ready' in hero ? hero.ready : hero.character)),
    monsters: kept.monsters.filter(({ monster }) => known.has(monster)),
  };
}

export function keepSetup(setup: PracticeSetup): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Private browsing: it lasts for this visit.
  }
}

/** What a fight against these enemies is worth, and what this party can take. */
export function worthOf({ heroes, level, monsters }: PracticeSetup, options: PracticeOptions) {
  const budget = { low: 0, moderate: 0, high: 0 };
  for (const hero of heroes) {
    const at = 'ready' in hero ? level : (options.characters.find(({ id }) => id === hero.character)?.level ?? 1);
    const share = options.budgets[at - 1];
    if (!share) continue;
    budget.low += share.low;
    budget.moderate += share.moderate;
    budget.high += share.high;
  }
  const xpOf = new Map(options.monsters.map(({ index, xp }) => [index, xp]));
  return { budget, xp: monsters.reduce((sum, { monster, count }) => sum + (xpOf.get(monster) ?? 0) * count, 0) };
}

/** One or two kinds of enemies, drawn by lot, that together come close to what `budget` allows. */
export function drawFoes(options: PracticeOptions, budget: number, random: () => number = Math.random): PracticeSetup['monsters'] {
  const most = Math.min(8, options.maxMonsters);
  const drawn: PracticeSetup['monsters'] = [];
  let left = budget;
  let places = most;
  for (let kinds = random() < 0.5 ? 1 : 2; kinds > 0 && places > 0; kinds -= 1) {
    const share = left / kinds;
    const fitting = options.monsters.filter(({ index, xp }) => xp > 0 && xp <= share && xp * places >= share * 0.7 && !drawn.some(({ monster }) => monster === index));
    const one = fitting[Math.floor(random() * fitting.length)];
    if (!one) continue;
    const count = Math.min(places, Math.floor(share / one.xp));
    drawn.push({ monster: one.index, count });
    left -= one.xp * count;
    places -= count;
  }
  return drawn;
}
