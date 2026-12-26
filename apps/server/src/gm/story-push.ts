import { loadScenario, type Scenario } from '@dnd/scenarios';
import type { Game } from '../game.ts';
import { arenaOptions } from './arena.ts';
import { HISTORY_WINDOW, playersWords } from './prompt.ts';
import { isDone } from './told-only.ts';

/**
 * Keeps the story moving. A small model talks on where it stands: in long games
 * played for a test the party spent fifteen turns on one village square, and
 * the same secret of the same well was found three times. The scenario knows
 * what could happen next, so after a few turns without a step it is said here.
 */

/** Every how many turns without a step the story gets one. */
const STILL = 2;
/** How often the way out is shown before the world moves without the party. */
const ROADS_SHOWN = 2;
/** How many of the last stories say where the party is drawn to. */
const LATELY = 8;
/** For how many turns a line may take up a call to another place. */
const CALL_HOLDS = 3;
/** How long a push waits for turns that have a matter of their own before it joins one. */
const PATIENCE = 4;
/** The share of a clue's words that one story must hold for it to count as known. */
const KNOWN = 0.6;

/** A step of a clock that stands for a date: "Day 5." or "First evening". */
const COUNTS_DAYS = /^(?:\d|day |night |(?:first|second|third|fourth|fifth) (?:evening|morning|day|night)|(?:birinci|[iİ]kinci|üçüncü|dördüncü|beşinci) (?:akşam|sabah|gün|gece))/i;

interface Memory {
  state: string;
  still: number;
  /** Clues handed out here. The log shows the others that were told. */
  clues: Set<string>;
  roads: number;
  /** Set once the players were told what they are here for. */
  offered: boolean;
  /** Where the party was called to, and how many turns that still holds. */
  called?: { goal: string; turns: number };
  /** How often a line has turned to each person, and what they have told. */
  asked: Map<string, number>;
  said: Set<string>;
  /** How often each thing to do was offered. */
  offers: string[];
  /** The clue handed out last, until a story has told it, and those handed out twice. */
  handed?: string;
  twice: Set<string>;
  /** What came last of a clue, a road and a clock. */
  turnOf: number;
  /** Turns since the party came to this place, or since a scene here was brought to its end. */
  since: number;
  /** The facts and rewards there were when the players took a way of their own. */
  own?: number;
  /** What the story was last pushed with. */
  order?: string;
  /** Where the party was when the turn began, and where it came from. */
  at: string;
  from?: string;
}

/** Lost with a restart of the server, which only starts the counting anew. */
const memories = new WeakMap<Game, Memory>();

export interface Push {
  /** What the model reads last. */
  order: string;
  /** A call that moves the world by itself. */
  call?: { name: 'advance_clock'; args: { clock: string } } | { name: 'start_encounter'; args: { encounter: string } };
}

/** Lower case in any language of the game: "İ" must become a plain "i", or "İskele" matches no "iskeleye". */
export const lowered = (text: string): string => text.replaceAll('İ', 'i').toLowerCase();
const stems = (text: string): Set<string> => new Set((lowered(text).match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 5)));

const stories = (game: Game): Set<string>[] => game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' ? [stems(event.text)] : []));

/** What counts as a step: a new place, a fact, a reward, a clock, a fight. */
const stateOf = (game: Game): string => {
  const { id, flags, rewards, clocks } = game.scenario!;
  // To and fro between two places is standing still: one party did it seven times in a row.
  return JSON.stringify([id, visitedPlaces(game).size, flags, rewards, clocks, game.encountersFought.length]);
};

/** Whether one single story holds most of a sentence. */
const holds = (told: readonly Set<string>[], text: string): boolean => {
  const own = [...stems(text)];
  return told.some((words) => own.filter((word) => words.has(word)).length / own.length >= KNOWN);
};
const isTold = (game: Game, text: string): boolean => holds(stories(game), text);

function knownClues(game: Game, scenario: Scenario, given: ReadonlySet<string>): Scenario['clues'] {
  const told = stories(game);
  return scenario.clues.filter(({ id, text }) => given.has(id) || holds(told, text));
}

/** The places of the scenario the party has been to, by id. */
export const visitedPlaces = (game: Game): Set<string> =>
  new Set(game.scenario ? [loadScenario(game.scenario.id, game.language).start.location, game.scenario.locationId, ...(game.scenario.journal ?? []).filter(({ kind }) => kind === 'place').map(({ id }) => id)] : []);

/** The one other place of the scenario a line names, if it is just one: "to the village square" needs no guess. */
export function namedPlace(game: Game, line: string): { to: string; name: string } | undefined {
  if (!game.scenario) return undefined;
  const lower = (text: string): string => text.toLocaleLowerCase(game.language);
  const said = lower(line);
  // The last letter may give way to a suffix.
  const named = loadScenario(game.scenario.id, game.language).locations.filter(({ id, name }) => id !== game.scenario!.locationId && said.includes(lower(name).slice(0, -1)));
  return named.length === 1 ? { to: named[0]!.id, name: named[0]!.name } : undefined;
}

/**
 * The one place a line speaks of in words of its own: the quarry, for "The mouth
 * of the quarry". Only a guess, for a question whether the party sets out.
 */
export function meantPlace(game: Game, line: string): { to: string; name: string } | undefined {
  if (!game.scenario || arenaOptions(game)) return undefined;
  const { locations } = loadScenario(game.scenario.id, game.language);
  const wordsOf = (name: string): string[] => [...stems(name)].filter((word) => word.length > 4);
  const said = stems(line);
  const heard = stories(game);
  const meant = locations.filter(({ id, name }) => id !== game.scenario!.locationId && wordsOf(name).some((word) => said.has(word) && heard.some((words) => words.has(word)) && locations.filter((other) => wordsOf(other.name).includes(word)).length === 1));
  return meant.length === 1 ? { to: meant[0]!.id, name: meant[0]!.name } : undefined;
}

/** Whether the players can know of a place: they were there, a road leads there from here, or a story or the player's own line speaks of it. */
export function isHeardOf(game: Game, place: string): boolean {
  if (!game.scenario) return false;
  const { locations } = loadScenario(game.scenario.id, game.language);
  if (visitedPlaces(game).has(place) || locations.find(({ id }) => id === game.scenario!.locationId)?.exits.some(({ to }) => to === place)) return true;
  const name = [...stems(locations.find(({ id }) => id === place)?.name ?? '')];
  const last = game.log.recent(1)[0];
  return [...stories(game), stems(last?.type === 'player_action' ? last.text : '')].some((words) => name.some((word) => words.has(word)));
}

/** What an arrival at a new place opens with: a jetty with nobody on it sent one party straight back. */
export function onArrival(game: Game): string {
  if (!game.scenario || game.inCombat) return '';
  const place = loadScenario(game.scenario.id, game.language).locations.find(({ id }) => id === game.scenario!.locationId);
  if (!place || place.features.length === 0) return '';
  return `\n\nThe party is here for the first time. This can be seen here: ${place.features.slice(0, 3).map(({ name, description }) => `${name} ("${description}")`).join(' ')} Let one thing of it, or somebody who is here, ask for the party at once: something is out of order, or somebody wants an answer. The options deal with what is here, and none leads back.`;
}

const levelOf = (game: Game): number => Math.max(...game.party.map(({ build }) => build.level));

const placeName = (scenario: Scenario, id: string): string => scenario.locations.find((place) => place.id === id)?.name ?? id;

/**
 * The first stretch of the shortest way to a place nobody has been to. Sent
 * back to where it came from, a party goes to and fro between two places. A
 * place the story has just spoken of comes first: footprints led to the quarry,
 * and the party was sent to the jetty.
 */
function roadOn(scenario: Scenario, from: string, visited: ReadonlySet<string>, told: readonly Set<string>[] = [], level = Infinity) {
  return nextRoad(scenario, from, visited, told, ({ goal }) => (scenario.regions.find(({ locations }) => locations.includes(goal))?.levels?.min ?? 0) <= level + 1) ?? nextRoad(scenario, from, visited, told, () => true) ?? scenario.locations.find((place) => place.id === from)?.exits.map((road) => ({ road, goal: road.to }))[0];
}

/** `fits` leaves out what is meant for a stronger party: a village of beginners was sent out to the wrecks four times. */
function nextRoad(scenario: Scenario, from: string, visited: ReadonlySet<string>, told: readonly Set<string>[], fits: (way: { goal: string }) => boolean) {
  const exitsOf = (id: string) => scenario.locations.find((place) => place.id === id)?.exits ?? [];
  const seen = new Set([from]);
  let ways = exitsOf(from).map((road) => ({ road, goal: road.to }));
  const spoken = ({ goal }: { goal: string }): boolean => {
    const name = [...stems(placeName(scenario, goal))].filter((word) => word.length > 4);
    return told.slice(-LATELY).some((words) => name.some((word) => words.has(word)));
  };
  let first: (typeof ways)[number] | undefined;
  while (ways.length > 0) {
    const fresh = ways.filter((way) => !visited.has(way.goal) && fits(way));
    const named = fresh.find(spoken);
    if (named) return named;
    // One stretch further on somebody may have spoken of a place, and no more than that.
    if (first) return first;
    first = fresh[0];
    for (const { goal } of ways) seen.add(goal);
    ways = ways.filter(({ goal }) => visited.has(goal)).flatMap(({ road, goal }) => exitsOf(goal).filter(({ to }) => !seen.has(to)).map(({ to }) => ({ road, goal: to })));
  }
  return first;
}

/** Whether the story may be moved on in this turn at all. */
const moves = (game: Game): boolean => game.scenario !== null && !game.inCombat && !game.log.isTakenUp && !arenaOptions(game) && game.log.recent(1)[0]?.type === 'player_action';

/** The skills that find something out. What they have shown once stays shown. */
export const FINDING = new Set(['investigation', 'perception', 'nature', 'arcana', 'history', 'medicine', 'religion', 'survival']);
/** The skills that change something: a door once opened stays open. One party forced the same trapdoor three times. */
const DOING = new Set(['athletics', 'sleight-of-hand', 'acrobatics', 'stealth']);

const reasonsOf = (game: Game, skills: ReadonlySet<string>): string[] => [
  ...new Set(game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'ability_check' && event.success && event.reason && skills.has(event.skill ?? '') ? [event.reason] : []))),
];
/** What the checks that found something out were for, the newest last. */
export const foundOut = (game: Game): string[] => reasonsOf(game, FINDING);
/** The same for what was opened, climbed or taken apart. */
export const broughtOff = (game: Game): string[] => reasonsOf(game, DOING);

/** Whether the player's line looks into what a check has shown already. In one game the same pearl was found four times. */
export function foundAgain(game: Game): boolean {
  const last = game.log.recent(1)[0];
  return moves(game) && last?.type === 'player_action' && isDone(last.text, foundOut(game), game.language);
}

/** How many turns back two failures still belong together. */
const FAILING = 4;
/** After so many turns with a check the next deed needs none. */
const IN_A_ROW = 3;
/** The last check that was made good, by its number in the log. */
const madeGood = new WeakMap<Game, number>();

/** Whether the dice hold the story up: two checks of the last turns have failed and none succeeded, or there was a check in each of the last three. True once for the same checks. */
export function keepsFailing(game: Game): boolean {
  if (!moves(game)) return false;
  const events = game.log.recent(HISTORY_WINDOW);
  // The last line is the one that is being answered.
  const from = events.filter(({ type }) => type === 'player_action').at(-1 - FAILING)?.seq ?? 0;
  const checks = events.flatMap((event) => (event.type === 'ability_check' && event.seq > Math.max(from, madeGood.get(game) ?? 0) ? [event] : []));
  const stuck = checks.length >= 2 && !checks.some(({ success }) => success);
  const third = events.filter(({ type }) => type === 'player_action').at(-1 - IN_A_ROW)?.seq ?? Infinity;
  if (!stuck && checks.filter(({ seq }) => seq > third).length < IN_A_ROW) return false;
  madeGood.set(game, checks.at(-1)!.seq);
  return true;
}

/** What the notes say a person does not know, or keeps for a certain moment. */
const KEPT = /bilmez|bilmiyor|bilmediğ|söylemez|yalnızca .*söyler|(?:does not|doesn't|do not|don't) know|(?:tells?|says?) (?:it|this|so) only|only (?:tells?|says?)|(?:never|not) (?:tells?|says?)/iu;

/** From which time on somebody the players turn to tells what they know. */
const GIVES_WAY = 2;
/** Words with which a line speaks to somebody. */
const TALKS = /[?"“]|(?<!\p{L})(?:konuş|sor|söyle|anlat|öğren|ask|talk|speak|tell|question)/iu;
/** Whether a line has words for anybody: nobody is won over by a party that only walks up to them. */
const talks = (line: string): boolean => TALKS.test(line);

/** Words that work on somebody. A question and going on with a talk are no reason for a die: the baker kept what she knew to herself for a DC 10. */
const WANTS = /(?<!\p{L})(?:ikna|kandır|yalan|blöf|tehdit|gözdağı|korkut|pazarlık|rüşvet|teklif|yalvar|zorla|baskı|persua|convinc|lie|lying|bluff|threat|intimidat|bargain|brib|offer|beg|demand|press)/iu;
export const winsOver = (line: string): boolean => WANTS.test(line);

/**
 * What the person a line speaks to tells at last. The notes list what everybody
 * knows, and a small model keeps it back: one party asked the same cook seven
 * times and heard seven riddles.
 */
export function givesWay(game: Game, line: string): string {
  const memory = memories.get(game);
  if (!moves(game) || !memory || !talks(line)) return '';
  const { locationId } = game.scenario!;
  const low = line.toLocaleLowerCase(game.language);
  const person = loadScenario(game.scenario!.id, game.language).npcs.find(({ name, location }) => location === locationId && low.includes(name.split(' ').at(-1)!.toLocaleLowerCase(game.language)));
  if (!person) return '';
  const times = (memory.asked.get(person.id) ?? 0) + 1;
  memory.asked.set(person.id, times);
  const told = stories(game);
  const open = person.knows.filter((known) => !KEPT.test(known));
  const fact = times < GIVES_WAY ? undefined : open.find((known) => !memory.said.has(known) && !holds(told, known));
  // With nothing left to tell she wiped her table for ten turns more.
  if (!fact) return times <= open.length ? '' : `\n${person.name} has told the players all they know. They say so in one short sentence, and then they want something of the players now: a hand with their work, an answer, a decision. No option speaks with ${person.name} again.`;
  memory.said.add(fact);
  return `\n${person.name} has been asked more than once and gives way now, in plain words and in their own voice. They tell this, complete, and no riddle and no warning in its place: "${fact}" One of the options makes use of it.`;
}

/** How many of the last stories may have brought a fact about. */
const JUST_NOW = 2;
/** Facts asked about in one turn. */
const FACTS = 2;

/**
 * Facts of the scenario the last stories speak of, with what was told. A bargain
 * is struck in words and calls for no tool: one party shook hands with the
 * smuggler, and the record of the game never heard of it.
 */
export function maybeTrue(game: Game): { told: string; facts: Array<{ flag: string; text: string }> } {
  if (!moves(game)) return { told: '', facts: [] };
  const events = game.log.recent(HISTORY_WINDOW).slice(0, -1).filter(({ type }) => type === 'narration' || type === 'player_action');
  const from = events.map(({ type }) => type).lastIndexOf('narration', events.map(({ type }) => type).lastIndexOf('narration') - JUST_NOW + 1);
  const last = events.slice(Math.max(0, from));
  const told = last.flatMap((event) => (event.type === 'narration' ? [`The game master told: "${event.text}"`] : event.type === 'player_action' ? [`A player wrote: "${playersWords(event.text)}"`] : [])).join('\n');
  const words = [stems(told)];
  const { flags } = loadScenario(game.scenario!.id, game.language);
  return { told, facts: flags.filter(({ id, wins, description }) => !wins && !game.scenario!.flags.includes(id) && holds(words, description)).slice(0, FACTS).map(({ id, description }) => ({ flag: id, text: description })) };
}

/** What the story was last pushed with, for the reports of a trial. */
export const lastOrder = (game: Game): string | undefined => memories.get(game)?.order;

/** Short lines that came out of several mouths: "Who is there?" was called five times in one night. */
function saidTwice(game: Game): string[] {
  const said = new Map<string, { line: string; times: number }>();
  for (const event of game.log.recent(HISTORY_WINDOW)) {
    if (event.type !== 'narration') continue;
    const lines = [...event.text.matchAll(/["“]([^"“”]+)["”]/g)].flatMap(([, words]) => words!.split(/(?<=[.!?…])\s+/)).map((line) => line.trim());
    for (const [key, line] of new Map(lines.map((line) => [(lowered(line).match(/\p{L}+/gu) ?? []).join(' '), line]))) {
      if (key.includes(' ')) said.set(key, { line, times: (said.get(key)?.times ?? 0) + 1 });
    }
  }
  return [...said.values()].filter(({ times }) => times > 1).map(({ line }) => line);
}

/** The people a sentence of the notes names, of whom neither the last story nor the deed says a word: nobody is set free by a door on the other side of the house. */
export function namesNobodyHere(game: Game, sentence: string, deed: string): boolean {
  if (!game.scenario) return false;
  const narrated = game.log.recent(HISTORY_WINDOW).filter((event) => event.type === 'narration').at(-1);
  const near = `${narrated?.type === 'narration' ? narrated.text : ''}\n${deed}`;
  const named = loadScenario(game.scenario.id, game.language).npcs.map(({ name }) => name.split(' ').at(-1)!).filter((name) => sentence.includes(name));
  return named.length > 0 && !named.some((name) => near.includes(name));
}

/** How many turns back, and how often, the dice may fall for one talk. */
const TALK = 4;
const TALK_CHECKS = 2;
const SPEAKING = new Set(['persuasion', 'deception', 'intimidation']);
/** Whether the dice have fallen often enough for the talk that goes on. */
export function talkedOut(game: Game): boolean {
  if (!moves(game)) return false;
  const events = game.log.recent(HISTORY_WINDOW);
  const from = events.filter(({ type }) => type === 'player_action').at(-1 - TALK)?.seq ?? 0;
  const since = events.filter(({ seq }) => seq > from);
  return since.filter((event) => event.type === 'ability_check' && SPEAKING.has(event.skill ?? '')).length >= TALK_CHECKS;
}

/** What the players have learned: a small model has the same thing discovered again and again. */
export function alreadyKnown(game: Game): string {
  if (!moves(game)) return '';
  const known = knownClues(game, loadScenario(game.scenario!.id, game.language), memories.get(game)?.clues ?? new Set());
  const won = foundOut(game);
  const off = broughtOff(game);
  const said = saidTwice(game);
  const done = loadScenario(game.scenario!.id, game.language).rewards.filter(({ id }) => game.scenario!.rewards.includes(id));
  const beaten = (game.scenario!.journal ?? []).filter(({ kind }) => kind === 'won').slice(-3).map(({ id, own }) => (own ? id : (loadScenario(game.scenario!.id, game.language).encounters.find((encounter) => encounter.id === id)?.name ?? id)));
  const foes = loadScenario(game.scenario!.id, game.language).encounters.filter(({ name }) => beaten.includes(name)).flatMap(({ creatures }) => creatures.map(({ name, monster }) => name ?? monster));
  return [
    // The guards of a quarry rolled their stones again in the turn after they were beaten.
    beaten.length > 0 ? `\nThese fights are won: ${beaten.map((name) => `"${name}"`).join(', ')}. Those enemies${foes.length > 0 ? ` (${foes.join(', ')})` : ''} lie beaten or have run: none of them is here, speaks or works, and no new ones stand in their place, whatever the older description of the place in the notes says. The way they held is open.` : '',
    // One woman was cut loose and lay bound in the cellar again five turns later.
    done.length > 0 ? `\nThis has happened and stays so. No story and no option tells of it as still to come: ${done.slice(-4).map(({ when }) => `"${when}"`).join(' ')}` : '',
    known.length > 0 ? `\nThe players know this already. Nobody finds it out or tells it as news again: ${known.slice(-5).map(({ text }) => `"${text}"`).join(' ')}` : '',
    said.length > 0 ? `\nThese lines have been spoken more than once. Nobody says them again: ${said.slice(-5).map((line) => `"${line}"`).join(' ')}` : '',
    off.length > 0 ? `\nThis has come off already and stays so, what was opened is open: ${off.slice(-4).map((reason) => `"${reason}"`).join(' ')}` : '',
    won.length > 0 ? `\nThe players have looked into this with success. If one does it again, there is no check and nothing more to find: ${won.slice(-5).map((reason) => `"${reason}"`).join(' ')}` : '',
  ].join('');
}

/** The options without the way back to where the party has just come from, as long as a new place lies ahead. */
export function withoutWayBack(game: Game, options: readonly string[]): string[] {
  const memory = memories.get(game);
  if (!game.scenario || !memory) return [...options];
  const { id, locationId } = game.scenario;
  const from = memory.at === locationId ? memory.from : memory.at;
  const visited = visitedPlaces(game);
  const ahead = loadScenario(id, game.language).locations.find((place) => place.id === locationId)?.exits.some(({ to }) => !visited.has(to));
  return from !== undefined && ahead ? options.filter((option) => namedPlace(game, option)?.to !== from) : [...options];
}

/** So many turns the party may spend at one place before the scene there comes to its end. */
const SCENE_LASTS = 9;

/** An hour or a clock sets such a scene off, unless its sentence names the party too. The bell of the evening rang in the first talk of the morning. */
const BY_THE_HOUR = /(?<!\p{L})(?:gece|akşam|sabah|saat|açılış|başlangıç|ilk|üçüncü|night|evening|morning|clock|hour|opening|first)/iu;
const BY_THE_PARTY = /(?<!\p{L})(?:grup|the party|the group|the players)/iu;

/** A fight of the opening night: no line of a player brings it on, only time does. */
const OF_THE_OPENING = /(?<!\p{L})(?:ilk (?:gece|akşam)|açılış|başlangıç|macera başlarken|first (?:night|evening)|opening|as the adventure begins)/iu;
/** Turns at one place after which such an hour has come. */
const HOUR_COMES = 3;
/** Somebody who talks first starts no fight by the clock. */
const TALKS_FIRST = /saldırmaz|önce konuş|(?:not|never) attack|(?:speaks?|talks?) first/iu;

/** Scenes asked about in one turn. */
const SCENES_ASKED = 2;

/** So often a thing to do is offered. */
const OFFERED = 2;
/** The options that were not on offer again and again: "Talk to Hasene" stood there in seven turns of one game. Asked once a story. */
export function freshOptions(game: Game, options: readonly string[]): string[] {
  const memory = memories.get(game);
  if (!memory || !game.scenario) return [...options];
  const roads = new Set<string>();
  const fresh = options.filter((option) => {
    const to = namedPlace(game, option)?.to;
    // One way there is enough.
    if (to !== undefined) return !roads.has(to) && roads.add(to);
    return memory.offers.filter((old) => isDone(option, [old], game.language)).length < OFFERED;
  });
  memory.offers.push(...fresh);
  return fresh;
}

/** Leaves one option for each place: "enter the archive" and "go to the archive" are one way. */
export function oneWayEach(game: Game, options: readonly string[]): string[] {
  const roads = new Set<string>();
  return options.filter((option) => {
    const to = namedPlace(game, option)?.to;
    return to === undefined || (!roads.has(to) && roads.add(to));
  });
}

/** The fights of the scenario that wait at this place and have not been fought. */
const waiting = (game: Game): Scenario['encounters'] =>
  !moves(game) ? [] : loadScenario(game.scenario!.id, game.language).encounters.filter(({ id, location, kind }) => kind === 'combat' && location === game.scenario!.locationId && !game.encountersFought.includes(id));

/**
 * The scenes a player's line may set off here. Among thirty other moves a small
 * model overlooked them: one party went up to the man behind the onions five
 * times, and what the notes hold for that never began.
 */
export const waitingScenes = (game: Game, all = false): Array<{ id: string; trigger: string }> => waiting(game).filter(({ trigger }) => all || BY_THE_PARTY.test(trigger) || !BY_THE_HOUR.test(trigger)).slice(0, all ? undefined : SCENES_ASKED).map(({ id, trigger }) => ({ id, trigger }));

/** Whether a reward is for a fight that still waits here: a sharp look at the false cooks does not drive them out. */
export const isForWaitingFight = (game: Game, when: string): boolean => waiting(game).some(({ name }) => holds([stems(when)], name));

/** Whether a reward is for a fight the party has won. */
export const isForWonFight = (game: Game, when: string): boolean => {
  if (!game.scenario) return false;
  const won = new Set((game.scenario.journal ?? []).filter(({ kind }) => kind === 'won').map(({ id }) => id));
  // "Akşam çanı" is won and the reward says "akşam çanından": an ending may hide the word.
  const said = [...stems(when)];
  return loadScenario(game.scenario.id, game.language).encounters.some(({ id, name }) => won.has(id) && (holds([stems(when)], name) || [...stems(name)].every((stem) => said.some((word) => word.startsWith(stem)))));
};

/** Options that lead to places the story has named already, for a turn that offers nothing better. */
export function waysOn(game: Game): string[] {
  if (!game.scenario || arenaOptions(game)) return [];
  const { locations, npcs } = loadScenario(game.scenario.id, game.language);
  const { locationId } = game.scenario;
  const told = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' ? [event.text] : [])).join('\n').toLocaleLowerCase(game.language);
  const visited = visitedPlaces(game);
  const called = memories.get(game)?.called?.goal;
  const lower = (text: string): string => text.toLocaleLowerCase(game.language);
  // Somebody or something here comes before the way back: three turns in a row offered the theatre, a look around and a talk among friends.
  const people = npcs.filter(({ name, location }) => location === locationId && told.includes(lower(name.split(' ').at(-1)!))).map(({ name }) => name.split(' ').at(-1)!);
  const things = (locations.find(({ id }) => id === locationId)?.features ?? []).filter(({ name }) => told.includes(lower(name).slice(0, -1))).map(({ name }) => name);
  const tr = game.language === 'tr';
  const here = [
    ...(called !== undefined && called !== locationId ? [placeName({ locations } as Scenario, called)].map((name) => (tr ? `Yola çıkmak: ${name}` : `Set out for: ${name}`)) : []),
    ...things.map((name) => (tr ? `Yakından bakmak: ${name}` : `Take a close look: ${name}`)),
    ...people.map((name) => (tr ? `${name} ile açık konuşmak` : `Speak openly with ${name}`)),
  ];
  const fresh = freshOptions(game, here).slice(0, 2);
  if (fresh.length > 0) return fresh;
  return (locations.find(({ id }) => id === locationId)?.exits ?? [])
    .filter(({ to }) => told.includes(placeName({ locations } as Scenario, to).toLocaleLowerCase(game.language).slice(0, -1)))
    .sort((a, b) => Number(visited.has(a.to)) - Number(visited.has(b.to)))
    .slice(0, 2)
    .map(({ to }) => placeName({ locations } as Scenario, to))
    .map((name) => (game.language === 'tr' ? `Yola çıkmak: ${name}` : `Set out for: ${name}`));
}

/**
 * Who of the people the story has named is somewhere else. In a long game the
 * headman stood in his village and beside the party on the lighthouse at once.
 * Only names the players have heard: the others would slip out.
 */
export function elsewhere(game: Game): string {
  // Also asked after an arrival, when the player's line is no longer the last of the log.
  if (!game.scenario || game.inCombat || arenaOptions(game)) return '';
  const { locations, npcs } = loadScenario(game.scenario!.id, game.language);
  const { locationId } = game.scenario!;
  const told = game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' ? [event.text] : [])).join('\n');
  // Told of here a moment ago, somebody does not vanish while the players speak to them.
  const lately = memories.get(game)?.at === locationId ? game.log.recent(HISTORY_WINDOW).filter(({ type }) => type === 'narration').at(-1) : undefined;
  const present = (name: string): boolean => lately?.type === 'narration' && lately.text.includes(name.split(' ').at(-1)!);
  const away = npcs.filter(({ name, location }) => location !== undefined && location !== locationId && told.includes(name.split(' ').at(-1)!) && !present(name));
  const last = game.log.recent(1)[0];
  const sought = last?.type === 'player_action' ? away.filter(({ name }) => last.text.includes(name.split(' ').at(-1)!)) : [];
  const placeOf = (id: string): string => locations.find((place) => place.id === id)?.name ?? id;
  // Where somebody is can be a secret of its own: a boy lost for years was told to wait among the wrecks.
  const visited = visitedPlaces(game);
  const known = (id: string): boolean => visited.has(id) || told.toLocaleLowerCase(game.language).includes(placeOf(id).toLocaleLowerCase(game.language).slice(0, -1));
  // The miller sweeping by his wheel was told to be nowhere about.
  const here = npcs.filter(({ location }) => location === locationId).map(({ name }) => name);
  return [
    // Moonlight and noon came four turns apart, in one and the same talk.
    `\nThe party is at ${placeOf(locationId)}. The clock of the game says ${String(game.timeView().hour).padStart(2, '0')}:${String(game.timeView().minute).padStart(2, '0')}, ${game.timeView().part}: light and sky fit that. Whoever the GM notes place somewhere else is not here, unless the story has told that they came along: they do not speak or act in this turn, and no option talks to them.`,
    here.length > 0 ? ` The GM notes place these here: ${here.join(', ')}. Do not tell that they are away or nowhere to be seen, unless the story has already told that they left.` : '',
    away.length > 0 ? ` Not here: ${away.map(({ name, location }) => (known(location!) ? `${name} (${placeOf(location!)})` : name)).join(', ')}. Do not say where anybody is, unless the players ask for it and could know.` : '',
    ...sought.map(({ name, location }) => ` The player's line turns to ${name}, who does not hear it and does not answer: say in half a sentence that ${name} is ${known(location!) ? `at ${placeOf(location!)}` : 'not here, and not where'}, and tell what else the deed brings here.`),
  ].join('');
}

/**
 * The place the story has just called the party to. A player who answers "I run
 * down the stairs" names no place, and three such lines in a row left the party
 * on top of the tower. Asked for once a turn.
 */
export function calledTo(game: Game, line = ''): { to: string; name: string } | undefined {
  const called = memories.get(game)?.called;
  if (!called || !moves(game) || memories.get(game)!.state !== stateOf(game) || called.turns === 0) return undefined;
  const scenario = loadScenario(game.scenario!.id, game.language);
  // The way may lead through places the party knows. Set down there, it lost the thread and stayed.
  const to = called.goal;
  if (to === game.scenario!.locationId) return undefined;
  called.turns -= 1;
  // Somewhere else, by name.
  const named = namedPlace(game, line);
  if (named && named.to !== to) return undefined;
  return { to, name: placeName(scenario, to) };
}

/**
 * Called once a turn. Says what moves the story on when it has stood still, and
 * undefined otherwise. With `busy` the turn has a matter of its own, such as a
 * check: it is counted, and the push waits a while.
 */
/** What a deed that succeeds here turns up: the next clue of the place that no story has told yet. */
export function clueFound(game: Game): string | undefined {
  if (!game.scenario) return undefined;
  const { locationId } = game.scenario;
  const scenario = loadScenario(game.scenario.id, game.language);
  const memory = memories.get(game);
  const known = new Set(knownClues(game, scenario, memory?.clues ?? new Set()).map(({ id }) => id));
  const here = new Set([locationId, ...scenario.npcs.filter(({ location }) => location === locationId).map(({ id }) => id)]);
  const clue = scenario.clues.find(({ id, foundAt }) => !known.has(id) && foundAt.some((place) => here.has(place)));
  if (!clue) return undefined;
  memory?.clues.add(clue.id);
  return clue.text;
}

/**
 * The players have gone a way of their own. It may lead somewhere the notes never go, so from here until
 * the next fact or reward of the scenario nothing calls them back to the road of the notes.
 */
export function ownWay(game: Game): void {
  const memory = game.scenario && memories.get(game);
  if (!memory) return;
  memory.own = milestones(game);
  delete memory.called;
  [memory.still, memory.since] = [0, 0];
}

const milestones = (game: Game): number => game.scenario!.flags.length + game.scenario!.rewards.length;

export function storyPush(game: Game, busy: boolean): Push | undefined {
  const push = nextPush(game, busy);
  const memory = memories.get(game);
  if (memory) memory.order = push?.order;
  return push;
}

function nextPush(game: Game, busy: boolean): Push | undefined {
  if (!moves(game)) return undefined;
  const state = stateOf(game);
  const before = memories.get(game);
  const at = game.scenario!.locationId;
  const memory: Memory = before?.state === state ? before : { state, still: 0, clues: new Set(before?.clues), roads: 0, offered: before?.offered ?? false, asked: before?.asked ?? new Map(), said: before?.said ?? new Set(), offers: before?.offers ?? [], twice: before?.twice ?? new Set(), turnOf: before?.turnOf ?? 0, since: before?.since ?? 0, ...(before?.handed === undefined ? {} : { handed: before.handed }), at: before?.at ?? at, ...(before?.from === undefined ? {} : { from: before.from }), ...(before?.own === undefined ? {} : { own: before.own }) };
  if (memory.at !== at) [memory.from, memory.at, memory.since] = [memory.at, at, 0];
  memory.since += 1;
  memories.set(game, memory);
  memory.still += 1;
  const scenario = loadScenario(game.scenario!.id, game.language);
  const { locationId, clocks } = game.scenario!;
  // In one game nobody ever said what was wanted: the party searched the same drawer for fifteen turns.
  const [matter] = scenario.start.hooks;
  if (!memory.offered && matter) {
    memory.offered = true;
    if (visitedPlaces(game).size === 1 && !isTold(game, matter)) {
      memory.still = 0;
      const start = roadOn(scenario, locationId, visitedPlaces(game), [], levelOf(game));
      return { order: `\nAnswer what the player does. Then the players learn in this same turn why they are here, plainly, from somebody in the scene or as a thing they know themselves: "${matter}" Say what is wanted, by whom and by when, and the reward with its number where the sentence names one.${start ? ` Somebody also says where to begin: at ${placeName(scenario, start.goal)}, and what is to be found or asked there. The way: "${start.road.description}"` : ''} One of the options is to go there.` };
    }
  }
  if (memory.still < (busy ? PATIENCE : STILL)) return undefined;
  memory.still = 0;
  if (memory.own === milestones(game)) {
    return { order: '\nThe players are on a way of their own making. Answer what they do; then the next step grows out of what they have done: somebody it touched answers or asks something, or what they set going comes to a head. Do not lead them back to what the notes had planned. A new place or person may come of it: name it plainly. What they do about it is theirs to choose.' };
  }

  // The bell of the first evening never rang: the clock moved, and nothing started the attack.
  const due = !busy && memory.since > HOUR_COMES ? waiting(game).find(({ id, trigger, situation }) => !memory.said.has(id) && OF_THE_OPENING.test(trigger) && !BY_THE_PARTY.test(trigger) && !TALKS_FIRST.test(situation)) : undefined;
  if (due) {
    memory.said.add(due.id);
    return { order: `\nThe hour the notes wait for has come, whatever the players are doing. Tell it breaking in on them, with everybody in it: "${due.situation}"`, call: { name: 'start_encounter', args: { encounter: due.id } } };
  }

  // One clue in three never reached the players: the story went its own way. It is handed out once more.
  const lost = scenario.clues.find(({ id }) => id === memory.handed);
  if (lost && !memory.twice.has(lost.id) && !isTold(game, lost.text)) {
    memory.clues.delete(lost.id);
    memory.twice.add(lost.id);
  }
  delete memory.handed;
  const here = new Set([locationId, ...scenario.npcs.filter(({ location }) => location === locationId).map(({ id }) => id)]);
  const known = new Set(knownClues(game, scenario, memory.clues).map(({ id }) => id));
  const clue = scenario.clues.find(({ id, foundAt }) => !known.has(id) && foundAt.some((place) => here.has(place)));
  const answer = '\nThe story has stood still for some turns. Answer what the player does in one or two sentences, and then the story moves on by itself. A plan of the players\' own goes on: what comes now meets them on their way and does not take its place.';
  const way = roadOn(scenario, locationId, visitedPlaces(game), stories(game), levelOf(game));
  // One party stayed twenty-four turns at the table of one vizier, who had no more to say than that time was short.
  if (way && memory.since >= SCENE_LASTS) {
    memory.since = 0;
    memory.called = { goal: way.goal, turns: CALL_HOLDS };
    const [name, first] = [placeName(scenario, way.goal), placeName(scenario, way.road.to)];
    return { order: `\nThis scene has lasted long enough and comes to its end in this turn. Answer the player's deed in one or two sentences. Then all that the players have done here has its consequence, one that fits it: what was taken, spilled, broken or threatened is noticed and answered, and trust that was won opens a door. Whoever they have been with stops talking and acts: goes, sends them out, calls somebody, or takes them along. Nobody warns or says again that time is short. It leaves the players a real choice, and one side of it leads to ${name}${first === name ? '' : `, by way of ${first}`}: "${way.road.description}" Say what is to be had there. One of the options is to go there, the others are different answers to what has just happened. The party stays where the player's own line puts it.` };
  }
  // The last step is the bitter end of a clock and stays with the GM. Days do not pass while somebody finishes a sentence.
  const clock = scenario.clocks.find(({ id, steps }) => (clocks[id] ?? 0) < steps.length - 1 && !COUNTS_DAYS.test(steps[clocks[id] ?? 0]!));
  // Something to learn, somewhere to go, something that happens, in turn: four clues in a row were ten turns of talk at one table.
  // A talk or a danger of the notes has no fight to call for, and was never opened at all.
  const scene = scenario.encounters.find(({ id, kind, location, situation }) => kind !== 'combat' && location === locationId && !memory.said.has(id) && !isTold(game, situation));
  const kinds = [clue && 'clue', way && memory.roads < ROADS_SHOWN && 'road', clock && 'clock', scene && 'scene'];
  const kind = [0, 1, 2, 3].map((step) => kinds[(memory.turnOf + step) % 4]).find(Boolean);
  if (!kind) return undefined;
  memory.turnOf = kinds.indexOf(kind) + 1;
  if (clue && kind === 'clue') {
    memory.clues.add(clue.id);
    memory.handed = clue.id;
    return { order: `${answer} In this turn the players learn this, plainly and completely, through something they see or somebody who says it: "${clue.text}" Show it as an event and not as a hint. Do not add what it means. One of the options follows it up.` };
  }

  if (way && kind === 'road') {
    memory.roads += 1;
    memory.called = { goal: way.goal, turns: CALL_HOLDS };
    const [name, first] = [placeName(scenario, way.goal), placeName(scenario, way.road.to)];
    return { order: `${answer} ${clue ? 'There is more to learn elsewhere than here.' : 'There is nothing new left to learn here.'} The next step lies at ${name}: somebody says so plainly, or a thing found here shows it, with a name or a thing that is to be had there.${matter ? ` It belongs to what the party is here for: "${matter}"` : ''} No cry from afar and no smoke on the horizon. The way there${first === name ? '' : `, which leads through ${first}`}: "${way.road.description}" Say the name ${name} and why it cannot wait. One of the options is to go there. The party stays where the player's own line puts it: do not move it there yourself.` };
  }

  if (scene && kind === 'scene') {
    memory.said.add(scene.id);
    return { order: `${answer} Then this happens here, told as it is seen and heard: "${scene.situation}" It is not settled: the players choose what to do about it. One of the options takes it up.` };
  }

  return { order: `${answer} The clock of the scenario has moved. The first sentence shows this happening, here and now or as news that somebody brings: "${clock!.steps[clocks[clock!.id] ?? 0]}" If the party has made it impossible, tell what those behind it do instead.`, call: { name: 'advance_clock', args: { clock: clock!.id } } };
}
