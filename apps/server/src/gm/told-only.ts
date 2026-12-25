import { loadScenario } from '@dnd/scenarios';
import type { Game } from '../game.ts';
import { HISTORY_WINDOW } from './prompt.ts';
import { withoutUntold, type SplitNarration } from './suggestions.ts';

/** The same for two options that differ in the ending of their last word alone, as "hana girmek" and "hana girin" do. */
const deedOf = (option: string, language: string): string => {
  const words = option.replace(/['’]/g, '').toLocaleLowerCase(language).match(/\p{L}+/gu) ?? [];
  return [...words.slice(0, -1), words.at(-1)?.slice(0, 3)].join(' ');
};

/** Words that say nothing of a deed: "to look into it" matched every look into anything. */
const EMPTY = new Set(['için', 'gibi', 'daha', 'sonra', 'with', 'into', 'from', 'that', 'this']);
const stemsOf = (line: string, language: string): Set<string> => new Set((line.toLocaleLowerCase(language).match(/\p{L}{4,}/gu) ?? []).filter((word) => !EMPTY.has(word)).map((word) => word.slice(0, 4)));

/** How much of the shorter line the longer one must hold to be the same deed. */
const SAME_DEED = 0.75;

/** Whether an option asks for what a player has done, in whatever words: "look at the tracks" after "I go over to look at the wet tracks". */
export function isDone(option: string, done: readonly string[], language: string): boolean {
  const own = stemsOf(option, language);
  return done.some((line) => {
    const other = stemsOf(line, language);
    const least = Math.min(own.size, other.size);
    return least >= 2 && [...own].filter((word) => other.has(word)).length / least >= SAME_DEED;
  });
}

/** Leaves out the options that say what an earlier one says, or what the players have just done. */
export function withoutTwins(options: readonly string[], language: string, done: readonly string[] = []): string[] {
  const seen = new Set(done.map((line) => deedOf(line, language)));
  return options.filter((option) => {
    const deed = deedOf(option, language);
    if (seen.has(deed) || isDone(option, done, language)) return false;
    seen.add(deed);
    return true;
  });
}

/** How many of the newest lines of the players an option must not repeat. */
const LINES = 8;

/** An option that talks of the rules: "make a nature check". */
const RULES = /(?<!\p{L})(?:checks? yap|make an? [\p{L} -]*check|DC ?\d|d20)/iu;

/** The check an option names behind what it offers. */
const OF_THE_DICE = /\s*\([^)]*(?:check|kontrol|DC|zar)[^)]*\)/iu;

/** The options without the people and places of the scenario that the players have not heard of: the GM's notes hold them all from the start. */
export function onlyWhatWasTold(game: Game, { narration, suggestions: offered }: SplitNarration): string[] {
  const done = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'player_action' ? [event.text] : [])).slice(-LINES);
  const suggestions = withoutTwins(offered.map((option) => option.replace(OF_THE_DICE, '')).filter((option) => !RULES.test(option)), game.language, done);
  if (!game.scenario || suggestions.length === 0) return suggestions;
  const { id, locationId } = game.scenario;
  const { npcs, locations } = loadScenario(id, game.language);
  const told = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' || event.type === 'player_action' ? [event.text] : event.type === 'combat' ? event.lines : []));
  const party = game.party.flatMap(({ build }) => [build.name, build.backstory ?? '']);
  return withoutUntold(
    suggestions,
    [...told, ...party, narration].join('\n'),
    { people: npcs.map((npc) => npc.name), places: locations.filter((place) => place.id !== locationId).map((place) => place.name) },
    game.language,
  );
}
