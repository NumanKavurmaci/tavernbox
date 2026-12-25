import { cannotAct } from '@dnd/rules-engine';
import { loadScenario, type Encounter } from '@dnd/scenarios';
import type { Game } from '../game.ts';
import { HISTORY_WINDOW } from './prompt.ts';

/**
 * An arena is a scenario whose fights stand ready again and again. Its players
 * have come to fight: the game itself opens the gate they name and tells the
 * step from one fight to the next, with no AI to wait for or to talk them out of it.
 */

type Language = Game['language'];

/**
 * The gates of an arena: fights that stand ready again and again, whether or
 * not they were won, and once every one of them was, the last fight as well.
 * None where that last fight waits: there the story has the word.
 */
export function gatesOf(game: Game): readonly Encounter[] {
  if (!game.scenario || game.inCombat) return [];
  const { id: scenarioId, locationId, flags: known } = game.scenario;
  const { encounters, flags } = loadScenario(scenarioId, game.language);
  const fights = encounters.filter(({ kind }) => kind === 'combat');
  const gates = fights.filter(({ again }) => again);
  const finale = gates.length === 0 ? [] : fights.filter(({ id, again }) => !again && !game.encountersFought.includes(id));
  if (finale.some(({ location }) => location === locationId)) return [];
  const counted = flags.filter(({ wins }) => wins !== undefined);
  return counted.length > 0 && counted.every(({ id }) => known.includes(id)) ? [...gates, ...finale] : gates;
}

/** The name a player calls it by: "Kum Kapısı" of "Kum Kapısı: Kalabalık". */
export const gateName = ({ name }: Encounter): string => name.split(':')[0]!.trim();

/** The one gate a line names, if it names one and no other. */
export function namedGate(game: Game, line: string): Encounter | undefined {
  const low = (text: string): string => text.toLocaleLowerCase(game.language);
  const named = gatesOf(game).filter((gate) => low(line).includes(low(gateName(gate))));
  return named.length === 1 ? named[0] : undefined;
}

/** How an option of an arena reads, and by which its fight is known again without a question. */
const ENTER: Readonly<Record<Language, string>> = { tr: 'dövüşe gir', en: 'enter the fight' };

/** Where the arena goes on: first the gates nobody has opened yet, then those after the one opened last. */
export function gatesAhead(game: Game): readonly Encounter[] {
  const gates = gatesOf(game);
  const before = game.log.recent(HISTORY_WINDOW).map((event) => (event.type === 'player_action' ? namedGate(game, event.text) : undefined)).findLast((gate) => gate !== undefined);
  const from = before ? gates.indexOf(before) + 1 : 0;
  const round = [...gates.slice(from), ...gates.slice(0, from)];
  const isNew = ({ id }: Encounter): boolean => !game.encountersFought.includes(id);
  return [...round.filter(isNew), ...round.filter((gate) => !isNew(gate))];
}

/** The options after every turn between the fights of an arena, written here: a small model leaves the next fight out. Undefined anywhere else. */
export function arenaOptions(game: Game): readonly string[] | undefined {
  const ahead = gatesAhead(game).slice(0, 2);
  if (ahead.length === 0) return undefined;
  const party = game.views().filter((view) => !view.dead);
  const hurt = party.filter((view) => view.hp < view.hpMax);
  // Without Hit Dice a Short Rest gives no Hit Points back.
  const rest = hurt.some(({ hitDiceLeft }) => hitDiceLeft > 0) ? 'Short Rest' : 'Long Rest';
  // Nobody goes through a gate lying down.
  if (party.every(cannotAct)) return [game.language === 'tr' ? 'Long Rest yapıyoruz' : 'We take a Long Rest'];
  return [...ahead.map((gate) => `${gateName(gate)}: ${ENTER[game.language]}`), ...(hurt.length > 0 ? [game.language === 'tr' ? `${rest} yapıyoruz` : `We take a ${rest}`] : [])];
}

/** Going at a gate, in the words of the players, and the words that take it back. */
const GOES = /(?<!\p{L})(?:gir|gid|git|yönel|yaklaş|ilerle|dön|aç|saldır|dal|geç|seç|savaş|dövüş|enter|go|open|attack|charge|step|walk|return|choose|fight)/iu;
const ONLY_LOOKS = /\?|(?<!\p{L})(?:bak|incele|sor|konuş|iz(?:i|ler)|dinle(?!n)|okuyor|levha|istemi|vazgeç|look|examin|inspect|ask|talk|listen|read|trace|track|not |don't)/iu;

const NO_FIGHT = /(?:dövüş|savaş)\p{L}*\s+iste(?:mi|me)|(?:don't|do not) want to fight/iu;

/** Whether a line plainly wants no fight, so that nobody has to be asked. */
export const wantsNoFight = (line: string): boolean => NO_FIGHT.test(line) || (ONLY_LOOKS.test(line) && !GOES.test(line));

/** The gate a line goes at beyond doubt: one of the options, the bare name, or the name with a word of going. */
function gateEntered(game: Game, line: string): Encounter | undefined {
  const gate = namedGate(game, line);
  if (!gate || ONLY_LOOKS.test(line)) return undefined;
  const rest = line.replace(new RegExp(gateName(gate), 'iu'), '');
  return GOES.test(rest) || rest.replace(/[^\p{L}]/gu, '') === '' ? gate : undefined;
}

/** How the last fight ended, while nothing has been told or said since. */
function justOver(game: Game): 'won' | 'lost' | undefined {
  const last = game.log.recent(HISTORY_WINDOW).findLast(({ type }) => type !== 'character');
  const end = last?.type === 'combat' ? last.events.find((event) => event.type === 'combat_end') : undefined;
  return end && (end.winner === 'party' ? 'won' : 'lost');
}

/** What the scenario has written for the players, another line each time. */
export function toldOf(game: Game, gate: Encounter, moment: 'start' | 'won' | 'lost'): string | undefined {
  const lines = gate.told?.[moment];
  return lines?.[game.log.recent(HISTORY_WINDOW).length % lines.length];
}

/** A turn of an arena that needs no AI: the words for the players and their options. Undefined when there is something to judge. */
export async function arenaTurn(game: Game): Promise<{ narration: string; suggestions: string[] } | undefined> {
  // A party that comes back to the arena is told first where it stands.
  if (gatesOf(game).length === 0 || game.log.isTakenUp) return undefined;
  const over = justOver(game);
  if (over) {
    // By the fight itself: a gate the players only spoke of took the words of its victory eight times.
    const named = game.log.recent(HISTORY_WINDOW).map((event) => (event.type === 'player_action' ? namedGate(game, event.text) : undefined));
    const gate = gatesOf(game).find(({ id }) => id === game.lastFought) ?? named.findLast((entry) => entry !== undefined) ?? gatesOf(game)[0]!;
    // After the last fight the story ends, and that is for the GM to tell.
    const narration = gate.again && gate.location === game.scenario!.locationId ? toldOf(game, gate, over) : undefined;
    return narration === undefined ? undefined : { narration, suggestions: [...(arenaOptions(game) ?? [])] };
  }
  const last = game.log.recent(1)[0];
  const gate = last?.type === 'player_action' ? gateEntered(game, last.text) : undefined;
  const narration = gate && toldOf(game, gate, 'start');
  if (!gate || narration === undefined || game.views().every((view) => view.dead || cannotAct(view))) return undefined;
  if (game.scenario!.locationId !== gate.location) game.moveParty(gate.location);
  game.startScenarioEncounter(gate.id);
  await game.fightBegun();
  return { narration, suggestions: [] };
}
