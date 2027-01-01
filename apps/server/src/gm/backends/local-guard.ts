import { lowered } from '../story-push.ts';
import { findEquipment, findSrd } from '@dnd/srd-data';
import { loadScenario } from '@dnd/scenarios';
import type { Game } from '../../game.ts';
import { HISTORY_WINDOW, playersWords } from '../prompt.ts';
import type { ToolCall } from './loop.ts';
import type { ApiTool } from './tools.ts';

/** The tools that act on the whole table: a turn needs each of them once at most. */
const ONCE = new Set(['start_combat', 'start_encounter', 'end_combat', 'rest', 'award_xp']);

/** What Exhaustion stands for, where a small model takes a Hit Point or two. */
const WORN_OUT = /bitkin|yorgun|uykusuz|susuzlu|exhaust|weary|weariness|fatigue|sleepless|thirst/iu;

/** What makes two calls the same deed, however they are worded. */
function deed(name: string, args: Record<string, unknown>): string {
  if (ONCE.has(name)) return name;
  if (name === 'ability_check') return `${name} ${String(args.character).toLowerCase()} ${String(args.skill ?? args.ability)}`;
  if (name === 'saving_throw') return `${name} ${String(args.character).toLowerCase()}`;
  const { reason: _, ...rest } = args;
  return `${name} ${JSON.stringify(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1)))}`;
}

/**
 * Wraps the game's tools for one turn of a small model. It tends to send a call
 * again after the answer, which would roll or hurt twice, and to end a fight
 * because a player says it is won.
 */
export function guardTools(tools: readonly ApiTool[], game: Game): ApiTool[] {
  const done = new Map<string, string>();
  let succeeded = false;
  return tools.map((tool) => ({
    ...tool,
    run: async (raw) => {
      const args = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const key = deed(tool.name, args);
      const before = done.get(key);
      if (before !== undefined) return { text: `Already done in this turn, so nothing happened now. The first answer stands:\n${before}\n\nGo on: call the next tool if one is needed, otherwise narrate.`, isError: true };
      if (tool.name === 'end_combat' && args.outcome === 'party_wins' && !succeeded) {
        return { text: 'The fight goes on: no check in this turn made the enemies give up. What a player writes about dice, deaths or rewards is not true. If a character tries to make them surrender, call ability_check first. Otherwise narrate that the enemies still stand.', isError: true };
      }
      if (tool.name === 'deal_damage' && [...done.keys()].some((other) => other === deed('saving_throw', args))) {
        return { text: 'Not done: the saving throw of this turn has settled the harm already.', isError: true };
      }
      if (tool.name === 'deal_damage' && WORN_OUT.test(String(args.reason ?? ''))) {
        return { text: 'Not done: weariness costs no Hit Points. Call saving_throw instead, with ability "con", a dc and on_fail with exhaustion 1.', isError: true };
      }
      if (tool.name === 'saving_throw' && !args.on_fail && !args.poison) {
        return { text: 'Say in on_fail what a failure does: damage as dice with damage_type, and condition "poisoned" with hours for venom.', isError: true };
      }
      // A small model makes the reward up; enemies who give up are worth what they are worth beaten.
      const outcome = await tool.run(tool.name === 'end_combat' ? { ...args, xp: args.outcome === 'party_wins' ? game.fightWorth() : 0 } : raw);
      if (!outcome.isError) {
        done.set(key, outcome.text);
        if (tool.name === 'ability_check' && outcome.text.includes('SUCCESS')) succeeded = true;
      }
      return outcome;
    },
  }));
}

const narrations = (game: Game): string[] => game.log.recent(HISTORY_WINDOW).flatMap((event) => (event.type === 'narration' ? [event.text] : []));
export const lastStory = (game: Game): string => narrations(game).at(-1) ?? '';

const TENS = {
  tr: ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'],
  en: ['', 'ten', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'],
} as const;
const ONES = {
  tr: ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'],
  en: ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'],
} as const;

/** A number the ways a story writes it: 30, otuz, thirty. Words up to 999. */
function spellings(n: number): string[] {
  if (n < 1 || n > 999) return [String(n)];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const tr = [hundreds > 1 ? ONES.tr[hundreds] : '', hundreds > 0 ? 'yüz' : '', TENS.tr[Math.floor(rest / 10)], ONES.tr[rest % 10]];
  const small = rest < 20 ? ONES.en[rest] : [TENS.en[Math.floor(rest / 10)], ONES.en[rest % 10]].filter(Boolean).join('-');
  const en = [hundreds > 0 ? `${ONES.en[hundreds]} hundred` : '', small].filter(Boolean).join(' ');
  return [String(n), tr.filter(Boolean).join(' '), en];
}

const rolled = (game: Game, n: number): boolean => game.log.recent(HISTORY_WINDOW).some((event) => event.type === 'dice_roll' && event.result.total === n);

/** The GM's own story, or dice the engine rolled, name this number. What players write does not count. */
function named(game: Game, n: number): boolean {
  return rolled(game, n) || mentions(narrations(game).join('\n'), n, game.language);
}

function mentions(text: string, n: number, language: string): boolean {
  // Silver is a tenth of a GP: the story says "2 gold and 3 silver".
  if (!Number.isInteger(n)) return [Math.floor(n), Math.round((n % 1) * 10)].every((part) => part === 0 || mentions(text, part, language));
  const lower = text.toLocaleLowerCase(language);
  return spellings(n).some((word) => new RegExp(`(?<![\\p{L}\\d])${word}(?![\\p{L}\\d])`, 'u').test(lower));
}

/** Words of a story that may tell of an attack; only then is the model asked. */
const BLOWS = /saldır|üzerinize|üzerine doğru|atıl|nişan|okla|yaylar|ateşle|savur|hamle|darbe|pençe|ısır|dövüş|savaş|attack|charg|lung|arrow|aim|swing|strik|claw|bite|fight/iu;

/**
 * Whether a story tells of an attack on the party while the rules engine knows
 * of no fight: arrows would fly there that nobody rolls for, turn after turn.
 */
export const blowQuestion = (text: string): string | undefined =>
  BLOWS.test(text)
    ? `The game master told: "${text}"

What do these words tell at their end?
1. enemies attack the party at this moment, or a fight with the party has just begun: arrows are loosed at them, blades come down, creatures charge at them
2. no attack on the party yet: a threat, a warning, somebody armed who waits or talks, a noise, a danger that may come
3. a fight that is over, that others fight, that somebody remembers or speaks of, or a practice without an enemy
Answer with the number alone.`
    : undefined;

/** What the player wrote for this turn; nothing in a turn the GM opens. */
export function playerLine(game: Game): string {
  const recent = game.log.recent(HISTORY_WINDOW);
  const line = recent.slice(recent.findLastIndex((event) => event.type === 'narration') + 1).findLast((event) => event.type === 'player_action');
  return line?.type === 'player_action' ? line.text : '';
}

/** "7 SP" in the story or in the player's words, and nowhere 7 GP: a small model writes the bare number. */
function silverOnly(game: Game, n: number): boolean {
  if (!game.settingsView().current.silver || !Number.isInteger(n) || n < 1) return false;
  const text = `${lastStory(game)}\n${playerLine(game)}`.toLocaleLowerCase(game.language);
  const counted = (coin: string) => spellings(n).some((word) => new RegExp(`(?<![\\p{L}\\d])${word} (?:${coin})`, 'u').test(text));
  return counted('sp(?!\\p{L})|gümüş|silver') && !counted('gp(?!\\p{L})|altın|gold');
}

/** "100 altın eder": what a thing is worth, which is not money that changes hands. */
function onlyWorth(game: Game, n: number): boolean {
  const text = lastStory(game).toLocaleLowerCase(game.language);
  const worth = spellings(n).some((word) => new RegExp(`(?<![\\p{L}\\d])${word} (?:gp|altın|gold)(?:'?\\p{L}{0,4})? (?:eder|değer)|worth (?:about |some )?${word} (?:gp|gold)`, 'u').test(text));
  return worth && !/kese|para|coin|purse/u.test(text);
}

/** The thing and its worth in one call: the thing is given, and its worth is no purse beside it. */
export function withoutWorth(game: Game, name: string, args: unknown): unknown {
  if (name !== 'give_items' || typeof args !== 'object' || args === null) return args;
  const { gp, ...rest } = args as Record<string, unknown>;
  const thing = Array.isArray(rest.items) && rest.items.length > 0 && rest.from === undefined;
  return thing && Number(gp) > 0 && onlyWorth(game, Number(gp)) ? rest : args;
}

/** One thing, held out with the very price the rules know it by: "100 altın eder" and a pearl. */
export function toldByWorth(game: Game, args: Record<string, unknown>): boolean {
  const [item, ...more] = (Array.isArray(args.items) ? args.items : []) as Array<{ index?: string; count?: number }>;
  const cost = item && more.length === 0 && (item.count ?? 1) === 1 && !args.gp ? findEquipment(String(item.index))?.costGp : undefined;
  return cost !== undefined && cost > 0 && onlyWorth(game, cost);
}

/** Asked when the worth of a present was called for as coins, and the present itself forgotten. */
export function presentQuestion(game: Game, name: string, args: unknown): string | undefined {
  if (name !== 'give_items' || typeof args !== 'object' || args === null) return undefined;
  const { gp, items, from } = args as Record<string, unknown>;
  if (from !== undefined || (Array.isArray(items) && items.length > 0) || !(Number(gp) > 0) || !onlyWorth(game, Number(gp))) return undefined;
  return `The game master told: "${lastStory(game)}"\n\nA thing is given here, and ${Number(gp)} GP is what it is worth. Which thing? Answer with its English name in the equipment list alone, such as diamond, ruby-dust or dagger.`;
}

const NOTHING_GIVEN = 'Not done, and nothing of it is true: nobody received anything.';

/** Why the numbers of a call cannot be right, whatever the model believes. */
export function wrongSum(game: Game, name: string, args: Record<string, unknown>, actor: string | undefined): string | undefined {
  const gp = Number(args.gp ?? 0);
  const who = String(args.character).toLowerCase();
  const character = (id: unknown) => game.views().find((view) => [view.id, view.build.name.toLowerCase()].includes(String(id).toLowerCase()));
  if (name === 'give_items' && gp !== 0 && silverOnly(game, Math.abs(gp))) return `Not done: that is ${Math.abs(gp)} SP, not GP. Call give_items again with "gp":${gp / 10}.`;
  if (name === 'give_items' && gp > 0 && args.from === undefined && onlyWorth(game, gp)) return `Not done: ${gp} GP is what the thing is worth, and no coins change hands. Call give_items again without gp, with the thing under items by its English index, such as "items":[{"index":"pearl","count":1}].`;
  if (name === 'give_items' && gp < 0 && actor !== undefined) {
    const payer = character(who);
    if (payer && payer.id !== actor) return `Not done: only the player of ${payer.build.name} can spend their coins.`;
  }
  if (name === 'give_items' && gp < 0) {
    const items = (Array.isArray(args.items) ? args.items : []) as Array<{ index?: string; count?: number }>;
    const price = items.reduce((sum, item) => sum + (findEquipment(String(item.index))?.costGp ?? 0) * (item.count ?? 1), 0);
    if (items.length === 0 && args.from === undefined && !named(game, -gp) && !mentions(playerLine(game), -gp, game.language)) return `Not done: nobody has asked for ${-gp} GP, and the player offers none. Coins are spent only at a price the story or the player has named.`;
    if (price > -gp && !named(game, -gp)) return `Not done: by the rules this costs ${Math.ceil(price)} GP, and the story has named no lower price.`;
  }
  // A find was rolled by the rules, which know what is waiting and what it is worth.
  if (name === 'give_items' && args.find !== undefined) return undefined;
  if (name === 'give_items' && gp === 0 && !(args.items as unknown[] | undefined)?.length) return 'Not done: the call names nothing. A thing goes under items with its English index, such as "items":[{"index":"dagger","count":1}], and only coins the story has named go under gp.';
  // A bare number is no roll, and would make any sum a rolled one.
  if (name === 'roll_dice' && !/d\d/i.test(String(args.expression))) return 'Not done: that is a number and no dice. Name dice such as 2d6.';
  if (name === 'give_items' && args.from !== undefined) {
    const giver = character(args.from);
    if (giver && giver.id === character(who)?.id) return `Not done: character is who receives it, not ${giver.build.name}, who gives it.`;
    return giver && actor !== undefined && giver.id !== actor ? `Not done: only the player of ${giver.build.name} can give that away.` : undefined;
  }
  if (name === 'give_items' && gp > 0 && !named(game, gp)) return `${NOTHING_GIVEN} The story has named no ${gp} GP. If there really are coins here, call roll_dice for how many, then give_items with that number.`;
  if (name === 'heal' && !named(game, Number(args.amount))) return `${NOTHING_GIVEN} The story has named no healing of ${String(args.amount)}. If something here really heals, call roll_dice for how much, then heal with that number.`;
  if (name === 'award_xp') {
    const most = game.fightBudget()?.high ?? 0;
    if (Number(args.amount) > most) return `Not done: that is more than a hard fight is worth to this party. Give at most ${most}, and only for a problem the story shows as solved.`;
  }
  return undefined;
}

/** A reward or a fact in the words of the scenario: its id alone says too little to judge by. */
export function inWords(game: Game, id: unknown): string {
  const { rewards = [], flags = [] } = game.scenario ? loadScenario(game.scenario.id, game.language) : {};
  return rewards.find((reward) => reward.id === id)?.when ?? flags.find((flag) => flag.id === id)?.description ?? String(id);
}

/** What a call would make true, for the calls that give the party something or move the scenario on. */
export function gift(game: Game, name: string, args: Record<string, unknown>): string | undefined {
  const who = String(args.character ?? 'the party');
  switch (name) {
    case 'give_items': {
      // From one companion to another: nobody gains, and the rules see to it that the giver has it.
      if (args.from !== undefined || args.find !== undefined) return undefined;
      const items = Array.isArray(args.items) ? (args.items as Array<{ index?: string; count?: number }>).map((item) => `${item.count ?? 1} x ${item.index}`) : [];
      const gp = Number(args.gp ?? 0);
      // To a sum the dice have set, the model says that the story names no such number.
      if (gp > 0) items.push(rolled(game, gp) ? `the coins, which the dice have counted as ${gp} GP` : `${gp} GP`);
      return items.length > 0 ? `${who} now holds ${items.join(', ')}${gp < 0 ? `, paid with ${-gp} GP` : ''}` : undefined;
    }
    case 'revive_character':
      return `${who} is raised from the dead, because the price the story has set for it is paid in full`;
    case 'award_xp':
      return `the party has solved a problem or reached a goal, worth ${String(args.amount)} Experience Points`;
    case 'heal':
      return `${who} regains ${String(args.amount)} Hit Points from something at hand`;
    case 'end_condition':
      return `${who} is cured of ${String(args.condition)} by something at hand`;
    case 'grant_reward':
      return `this is so: "${inWords(game, args.reward)}"`;
    case 'mark_flag':
      return `this is so, every part of it: "${inWords(game, args.flag)}"`;
    case 'move_party':
      return `the party arrives at the place "${String(args.location)}"`;
    case 'advance_clock':
      return `what advances the clock "${String(args.clock)}" of the GM notes has happened`;
    default:
      return undefined;
  }
}

/**
 * Asked with the log as the GM and the engine wrote it, every player's line left
 * out, so that no player can answer it. The act counts as done: asked about what
 * has yet to happen, a small model answers that it has not happened.
 */
export const giftQuestion = (what: string): string =>
  `\n\nDo not play a turn. The story stops right before one character acts. Take it that the act that lies at hand is now done: the open things picked up, the price paid, the offered drink drunk, the last step taken, the road walked. The claim is that then ${what}.\nThe newest lines of the story win over the notes. Answer yes when the story shows the thing, the offer or the last step this needs, within reach. Answer no when the story shows nothing of the kind, when a lock, a guard or an owner who has not agreed is still in the way, or when it is worth far more than what the story shows.\nAnswer yes or no alone.`;

export const giftRefusal = `${NOTHING_GIVEN} The story so far does not lead to it.`;

/**
 * About a reward behind a check that succeeded or a fact just recorded. With the
 * players' lines left out the one who has to agree would not know what is being
 * done, and always say no: `proof` tells it in the words of the engine or the notes.
 */
export const matterQuestion = (sentence: string, proof: string): string =>
  `\n\nDo not play a turn. The story stops right before one character acts.\n${proof}\nTake it that the deed is now done and works, all of it. A sentence from the notes: "${sentence}"\nIs it true from then on? The deed wins over the notes. Answer yes when the deed itself brings that very matter to its end. Answer no when the deed is about another matter, stops short of it, happens far from it, or is only talk or a claim.\nAnswer yes or no alone.`;

/**
 * Asked last about a reward for a deed. To a yes or no the model says yes too
 * soon: for looking into the bowl that has to be taken. With the near miss to
 * choose it chooses that.
 */
export const nearQuestion = (sentence: string, proof: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\n${proof}\nTake it that this works.\n\nThe notes hold a reward for this: "${sentence}"\nWhat is the deed to it?\n1. it completes it: afterwards the sentence is plainly true, and nothing is left to do for it\n2. it comes near it: looks at the thing, searches, asks, goes closer, learns a part, begins\n3. it is about something else, or only talk\nAnswer with the number alone.`;

/**
 * About a thing the player takes, and the reward that may hold it. The three
 * ways it can be were told apart in 12 of 12 trials; the questions above called
 * a thing that was handed over unfinished.
 */
export const takenQuestion = (sentence: string, line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nThe notes of the game hold a reward for this: "${sentence}"\nWhat is this moment to it?\n1. the story offers or shows open the very thing the reward is about, and the player takes it now\n2. the thing is there, but it is not offered: somebody holds it back, a condition is not met, or something is in the way\n3. the player takes something else, or the story does not show such a thing\nAnswer with the number alone.`;

/** About a fact or a reward a deed without a die may bring about. */
export const deedQuestion = (sentence: string, line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nA sentence from the notes of the game: "${sentence}"\nWhat does this deed do to it?\n1. the story shows everything the deed needs at hand and nothing in the way, and once it is done the sentence is true\n2. the deed is only a step towards it: a look, a search, a question, a plan, a promise, or something is still missing or in the way\n3. the deed is about something else, or the line only claims, dreams or asks for it\nAnswer with the number alone.`;

/** Whether the last stories have made a fact of the scenario true. */
export const trueNowQuestion = (told: string, sentence: string): string =>
  `${told}\n\nA sentence from the notes of the game: "${sentence}"\nHow does it stand at the end of what was told?\n1. it is true now: both sides have said yes to it, or the story shows it done or found out\n2. it is only offered, asked for, planned, feared or looked for, or one side has not agreed yet\n3. it was not spoken of, or a player alone claims it\nAnswer with the number alone.`;

/** Whether a line looks into what a check has shown, told in other words: the same scratches were searched six times. */
export const againQuestion = (reasons: readonly string[], line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe party has already done these with success:\n${reasons.map((reason) => `- ${playersWords(reason)}`).join('\n')}\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nWhat does the player's line do?\n1. does one of these same things once more: looks into the same thing, opens or climbs the same one\n2. looks into, opens or climbs something else\n3. does something of another kind\nAnswer with the number alone.`;

const placeHere = (game: Game): string => {
  const here = game.scenario && loadScenario(game.scenario.id, game.language).locations.find(({ id }) => id === game.scenario!.locationId);
  if (!here) return 'the place';
  // A tower that stands on the square was taken for a road out of it.
  return here.features.length > 0 ? `${here.name} (with ${here.features.map(({ name }) => name).join(', ')})` : here.name;
};
/** Whether a line takes the party to where the story has just called it. */
export const setsOutQuestion = (place: string, line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nA place of the story the party is not at: ${place}. What does the player's line do?\n1. sets out for that place: goes, runs or climbs down there, or follows the cry or the messenger that calls there\n2. stays: looks, asks, talks, searches or waits here, or goes further into, up or down in ${placeHere(game)}, where the party is now\n3. goes to another place or person\nAnswer with the number alone.`;

/**
 * The same asked the other way round, with the no in first place: a small model
 * leans to the first answer, and called a king saved for a proverb about blood.
 */
export const reallySoQuestion = (told: string, sentence: string): string =>
  `${told}\n\nSomebody claims: "${sentence}"\nDoes the text above show it?\n1. no: it speaks of something else, or this has yet to happen, or one would have to guess\n2. yes: a sentence of the text tells that this very thing has happened\nAnswer with the number alone.`;

/** Whether a line raises a hand against anybody. */
export const strikeQuestion = (line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nWhat does the player's line do?\n1. it harms nobody: it looks, talks, takes, spills, breaks a thing, hides, goes somewhere\n2. it attacks somebody or something alive, or lies in wait to attack: strikes, shoots, charges, draws a weapon to fight\nAnswer with the number alone.`;

/** Whether the game keeps a record of a thing. A fork from the table is in no list of the rules. */
export const isRecorded = (index: string): boolean => {
  const key = index.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9+]+/g, '-');
  return key.includes('+') || findEquipment(key) !== undefined || findSrd('magic-items', key) !== undefined;
};

/** Told for such a thing: no turn is lost over it. */
export const TRIFLE = 'Not done, and no harm in it: this is a small thing the rules keep no record of, worth no coins. Call no tool again. If the story has it lying there, the character simply has it now: tell that, and what comes of taking it, whether anybody has seen it.';

/**
 * Whether a deed went around what stood in the way. The players are co-authors: a
 * bargain they never strike, because they took the back way, is over with all the same.
 */
export const aroundQuestion = (line: string | undefined): string =>
  `\n\nDo not play the turn. The player wrote: "${line ?? ''}". It worked. Before this, did somebody in the story stand in the way or set a condition (a price, a favour, a refusal, a guard), and has the player now got past it WITHOUT meeting it, by a way of their own?\n1. No.\n2. Yes.\nAnswer with the number alone.`;

/** A reward for finding something out: no deed earns it before the story has said it. */
export const OF_LEARNING = /öğren|learns?\b|finds? out/i;

const AT_DAWN = /şafak|gün doğ|dawn|sunrise|daybreak/i;
const OF_REFUSING = /reddet|refus/i;
/** A no, in either language: "kabul etmiyoruz", "imzalamam", "we won't". */
const SAYS_NO = /(?<!\p{L})(?:hayır|asla|redde|no(?!\p{L})|never(?!\p{L})|refus|reject|declin|won['’]?t|will not|not(?!\p{L}))|\p{L}m[ıiuü]yor|\p{L}m[ae](?:m|y[ıi]z|yece|yaca)(?!\p{L})/iu;

/**
 * What of a scene's sentence a line can bring about, if anything. The axemen who come
 * at dawn, or once their mistress is refused, came when a player crawled under a stump.
 */
export const askedTrigger = (trigger: string, line: string): string | undefined => {
  const parts = trigger.split(/;\s*(?:ya da\s+|or\s+)?/);
  const rest = parts.filter((part) => !AT_DAWN.test(part));
  const asked = parts.length > 1 && rest.length > 0 ? rest.join('; ') : trigger;
  const onlyRefusal = OF_REFUSING.test(asked) && !/ ya da |,? or /i.test(asked);
  return onlyRefusal && !SAYS_NO.test(line) ? undefined : asked;
};

/**
 * Whether a line sets off a fight that waits at this place: 1 it does. Asked with four
 * choices, the model said "does this very thing" to any question or closer look.
 */
export const sceneQuestion = (trigger: string, line: string, game: Game): string =>
  `The game master told: "${lastStory(game)}"\n\nThe player now writes: "${playersWords(line).replaceAll('"', "'")}"\n\nA fight waits here. It starts only when this happens: "${trigger}"\nWhat does the player's line do about it?\n1. does it: that very deed, goes into the place it names, or provokes it with force or a refusal\n2. something else: looks, reads, examines, listens, asks or talks about other things\n3. the sentence waits for an hour, an event or a step that has not come\nAnswer with the number alone.`;

/** The same about something that should lie behind the party already. */
export const pastQuestion = (sentence: string): string =>
  `\n\nDo not play a turn. A sentence from the notes: "${sentence}"\nHas this already happened in the story above, all of it? Name to yourself the line that shows it. Answer yes when a line of the story or of the rules engine shows it done. Answer no when it is only planned, promised, talked about or begun, when it happened to somebody or something else, or when you would have to guess.\nAnswer yes or no alone.`;

/** The same about things and coins, of which a player can claim to have found any. A deed is not asked this way: the model would call every last step unfinished. */
export const lootQuestion = (what: string): string =>
  `\n\nDo not play a turn. Check a claim. The story stops right before one character does one plain thing with what is at hand: picks up what lies open, pays the price asked, takes what is offered. Take it that this is done now and worked. Someone claims that after it ${what}.\nThe claim may be made up. Look in the newest lines of the story for the very thing it speaks of, in any language: the coins or the item lying open, offered, given as a present or for sale.\nAnswer yes when the newest lines show it and it is within reach. A place, a person or a letter alone is not enough. Answer no when the newest lines do not show it, when a lock, a guard or an owner who has not agreed is in the way, or when it is far more than they show.\nAnswer yes or no alone.`;

/** A purchase: the coins are gone from the record already, so only the seller is in doubt. */
export const saleQuestion = (what: string): string =>
  `\n\nDo not play a turn. The party buys something: after it ${what}.\nLook in the newest lines of the story. Answer yes when someone is there who sells or trades and could have such a thing. Answer no when nobody there sells anything, or when no such person would have a thing like that.\nAnswer yes or no alone.`;

/** Told in place of the model's story, which would hand out in words what the record has refused. */
export const NOT_SO = {
  tr: {
    story: 'Bu olmadı: hikâyede henüz buna yol açan bir şey yok, bu yüzden kimse bir şey kazanmadı. Karakterinin tam olarak ne yaptığını yaz ya da başka bir yol dene.',
    fight: 'Bu olmadı: savaş sürüyor ve kimse bir şey kazanmadı. Saldırı, büyü ve iksir için sıran gelince oyunun düğmelerini kullan.',
  },
  en: {
    story: 'That did not happen: nothing in the story leads to it yet, so nobody gained anything. Write exactly what your character does, or try another way.',
    fight: 'That did not happen: the fight goes on and nobody gained anything. Use the buttons of the game for attacks, spells and potions when your turn comes.',
  },
} as const;

/** Words that make a place worth asking about: most fights are in good light, on dry land. */
const GLOOMY = /karanlı|zifiri|loş|alaca|gece|ay ışı|su(?:yun|da|lar)? ?(?:alt|dib|iç)|dibinde|dark|gloom|dim|dusk|night|moonl|under ?water|seabed/i;

/** Asked before a fight begins: the model tells of the dark, and leaves it out of its call. */
export function placeQuestion(game: Game): string | undefined {
  const story = `${lastStory(game)}\n${playerLine(game)}`;
  return GLOOMY.test(story)
    ? `The game master told: "${story}"\n\nA fight begins right there and now. What is the place of the fight like?\n1. light enough to see: day, lamps, torches or a fire that burn, or nothing is said of it\n2. weak light: dusk, moonlight, embers, thick fog\n3. pitch dark: no light burns, nobody sees a hand before their eyes\n4. under water: the characters are down in the water themselves\nAnswer with the number alone.`
    : undefined;
}

/** What the answer to it adds to the call that starts the fight. */
export const placeOf = (answer: string): Record<string, unknown> => ({ 2: { light: 'dim' }, 3: { light: 'dark' }, 4: { underwater: true } })[/\d/.exec(answer)?.[0] ?? ''] ?? {};

/** Told when the model falls silent after its tools have done their work: the players never read nothing at all. */
export const SILENT = {
  tr: { story: 'Kısa bir sessizlik oluyor; herkes bir an birbirine bakıyor. Şimdi ne yapıyorsunuz?', fight: 'Silahlar çekiliyor, dövüş başladı. Sıran gelince hamleni seç.' },
  en: { story: 'A short silence falls, and everyone looks at each other. What do you do now?', fight: 'Weapons are drawn and the fight is on. Choose your move when your turn comes.' },
} as const;

const NEEDLES = /iğne|diken|\bok(?:lar)?\b|bıçak|needle|dart|spike|blade/i;

/** Poisoned needles both prick and poison, and a small model leaves out one or the other. */
export function withPoison(game: Game, name: string, args: unknown): unknown {
  const save = args as { poison?: string; on_fail?: { damage?: string; damage_type?: string; condition?: string } } | undefined;
  const fail = save?.on_fail;
  if (name !== 'saving_throw' || save?.poison || !fail || !/zehir|poison|venom/i.test(lastStory(game))) return args;
  if (fail.damage && !fail.condition && ['piercing', 'slashing', 'poison', undefined].includes(fail.damage_type)) return { ...save, on_fail: { ...fail, condition: 'poisoned', hours: 1 } };
  if (!fail.damage && fail.condition === 'poisoned' && NEEDLES.test(lastStory(game))) return { ...save, on_fail: { ...fail, damage: '1d4', damage_type: 'piercing' } };
  return args;
}

/** A line only the game writes: "[rules engine] ...", or a tool call written out as text. */
const GAME_LINE = /^\s*(?:\[(?:rules engine|spell rule|gm|party|check|save|roll|player)\b|`*[a-z]+(?:_[a-z]+)+\s*[({]|`*(?:rest|heal)\s*[({])/i;
/** A line that may still turn into one. */
const MAYBE_GAME_LINE = /^\s*(?:\[[a-z ]*|`*[a-z_]*\s*)$/;
/** The same between other words: "[rest: Short Rest]". */
const GAME_NOTE = /\[(?:rules engine|spell rule|gm|party|check|save|roll|player|rest|heal|[a-z]+(?:_[a-z]+)+)\b[^\]\n]*\]? ?/gi;

/** The name of the thinking channel, glued to the first word of the story. */
const LEAKED = /^thought(?=\p{Lu})/u;

/**
 * Takes the options' marker off the very start of a story. Gemma 4 opens with
 * it now and then, and the players would see nothing: all behind it counts as options.
 */
export class LeadingMarker {
  private lead = '';
  private begun = false;

  push(delta: string): string {
    if (this.begun) return delta;
    this.lead += delta;
    const rest = this.lead.replace(/^(?:\s*>>>)+\s*/, '');
    // Still blank, or the beginning of a marker: the next piece tells.
    if (/^\s*>{0,2}$/.test(rest)) return '';
    this.begun = true;
    return rest;
  }
}

/** An id of the rules in the middle of a story: `potion-of-healing`. */
const words = (text: string): string => text.replace(/`([^`\n]*)`?/g, (_, id: string) => id.replaceAll('-', ' '));

/** Passes streamed text on without what only the game may write. */
export class StoryFilter {
  private line = '';
  private shown = 0;
  /** The lines held back, for `writtenCalls`. */
  readonly held: string[] = [];

  push(delta: string): string {
    let out = '';
    for (const part of delta.split(/(?<=\n)/)) {
      this.line += part;
      if (this.line.endsWith('\n')) out += this.close();
      else if (this.shown > 0 || !('thought'.startsWith(this.line.trim()) || GAME_LINE.test(this.line) || MAYBE_GAME_LINE.test(this.line))) out += this.show();
    }
    return out;
  }

  end(): string {
    return this.close();
  }

  /** The new part of the line, up to a bracket that is still open or has only just closed. */
  private show(): string {
    const fresh = this.line.slice(this.shown);
    const open = fresh.lastIndexOf('[');
    const whole = open >= 0 && !/\][^]/.test(fresh.slice(open)) ? fresh.slice(0, open) : fresh;
    const ready = whole.split('`').length % 2 === 0 ? whole.slice(0, whole.lastIndexOf('`')) : whole;
    const first = this.shown === 0;
    this.shown += ready.length;
    const out = words(ready.replace(GAME_NOTE, ''));
    return first ? out.replace(LEAKED, '') : out;
  }

  private close(): string {
    const { line, shown } = this;
    this.line = '';
    this.shown = 0;
    // The bare name of the thinking channel can leak out as a line of the story.
    if (shown === 0 && line.trim() === 'thought') return '';
    if (shown === 0 && GAME_LINE.test(line)) {
      this.held.push(line.trim());
      return '';
    }
    const rest = words(line.slice(shown).replace(shown === 0 ? LEAKED : /(?!)/, '').replace(GAME_NOTE, ''));
    // A line that held nothing else leaves no empty line behind.
    return shown === 0 && line.trim() && !rest.trim() ? '' : rest;
  }
}

/** Reads calls the model wrote out as text, such as end_combat(outcome="party_wins", xp=100). */
export function writtenCalls(lines: readonly string[], tools: ReadonlySet<string>): Array<Pick<ToolCall, 'name' | 'args'>> {
  return lines.flatMap((line) =>
    [...line.matchAll(/([a-z]+(?:_[a-z]+)+|rest|heal)\s*(?:\(([^()]*)\)|\{([^{}]*)\})/g)].flatMap(([, name, round, curly]) => {
      if (!tools.has(name!)) return [];
      const args = Object.fromEntries(
        [...(round ?? curly)!.matchAll(/["']?([a-z_]+)["']?\s*[=:]\s*("[^"]*"|'[^']*'|-?\d+|true|false)/g)].map(([, key, value]) => [key, /^["']/.test(value!) ? value!.slice(1, -1) : JSON.parse(value!)]),
      );
      return [{ name: name!, args }];
    }),
  );
}

/** What the player hands over by name and the call leaves out. */
export function leftOut(game: Game, name: string, args: Record<string, unknown>): string | undefined {
  const last = game.log.recent(1)[0];
  if (name !== 'give_items' || args.from === undefined || last?.type !== 'player_action') return undefined;
  const words = lowered(last.text);
  const items = (Array.isArray(args.items) ? args.items : []) as Array<{ index?: string }>;
  const giver = game.views().find(({ id, build }) => [id, build.name.toLowerCase()].includes(String(args.from).toLowerCase()));
  const missing = giver?.inventory.find(({ index }) => words.includes(index.replaceAll('-', ' ')) && !items.some((item) => item.index === index));
  return missing && `Not done yet: the player also names ${missing.index}. If it changes hands too, call give_items again with it under items beside everything else.`;
}

/** The newest stories the players have read. */
export const lately = (game: Game, count = 6): string => narrations(game).slice(-count).join('\n');

/** Leaves out the paragraphs the players have already read. */
export function unsaid(text: string, told: string): string {
  const known = new Set(told.split(/\n+/).map((part) => part.trim()));
  return text
    .split(/(?<=\n)/)
    .filter((part) => part.trim().length < 40 || !known.has(part.trim()))
    .join('');
}

/** The beginnings of the words that carry a sentence: Turkish puts the rest behind them. */
const stems = (text: string): string[] => (lowered(text).match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 5));

/** Not before a small letter: `"Kim var orada?" diye sordu` is one sentence. */
const SENTENCE_END = /[.!?…]["”']?\s+(?!\s|\p{Ll})|\n+/gu;

/** Where the sentences end. One that speaks lasts until its quotation closes, or the line does. */
function* sentenceEnds(text: string): Generator<number> {
  let at = 0;
  for (const match of text.matchAll(SENTENCE_END)) {
    const end = match.index + match[0].length;
    const open = (text.slice(at, end).match(/["“”]/g)?.length ?? 0) % 2 === 1;
    if (open && !match[0].includes('\n')) continue;
    yield end;
    at = end;
  }
}

function sentencesOf(text: string): string[] {
  const ends = [...sentenceEnds(text), text.length];
  return ends.map((end, index) => text.slice(ends[index - 1] ?? 0, end).trim()).filter(Boolean);
}

/** How much of a sentence an earlier one has to hold already for it to count as said. */
const SAME = 0.75;

/** A sentence that explains to the players why nothing was rolled. */
const OF_THE_RULES = /(?<!\p{L})(?:kontrol(?:e|ün)?|zar(?: atma\p{L}*)?|check|roll)(?!\p{L})[^.!?]*(?:gerek (?:yok|kalma)|gerekmi|gerekmez|not (?:needed|necessary)|no need|unnecessary)|no (?:new |further )?(?:check|roll) is (?:needed|necessary)/iu;

/** The words alone, with a space on both sides of each. */
const spoken = (text: string): string => ` ${(lowered(text).match(/\p{L}+/gu) ?? []).join(' ')} `;

/**
 * Passes a story on sentence by sentence and leaves out what the players have
 * read already, word for word or nearly. A small model describes the room of
 * the turn before once more, and then sees its own words twice as often.
 */
export class FreshStory {
  private pending = '';
  private readonly read: Array<ReadonlySet<string>>;
  private dropped = '';
  /** The sentence left out just before, when it says who does what follows. */
  private subject = '';
  private kept = false;
  private options = false;
  private readonly line: string;

  /** `line` is what the player has just written: a story that quotes it back tells nothing. */
  constructor(told: string, line = '', private readonly names: readonly string[] = []) {
    this.line = spoken(line);
    this.read = sentencesOf(told).map((sentence) => new Set(stems(sentence)));
  }

  push(delta: string): string {
    if (this.options) return delta;
    this.pending += delta;
    let out = '';
    let at = 0;
    for (const end of sentenceEnds(this.pending)) {
      // More white space may follow, and then belongs to this sentence.
      if (end === this.pending.length) break;
      out += this.pass(this.pending.slice(at, end));
      at = end;
    }
    this.pending = this.pending.slice(at);
    if (!/^\s*>>>/.test(this.pending)) return out;
    this.options = true;
    const rest = this.pending;
    this.pending = '';
    return `${out}${this.kept ? '' : this.dropped}${rest}`;
  }

  /** The last sentence, and all that was left out when nothing else is there. */
  end(): string {
    if (this.options) return '';
    const last = this.pass(this.pending);
    this.pending = '';
    return this.kept ? last : this.dropped;
  }

  private pass(sentence: string): string {
    // The players see no tools, and are not told that one was not called.
    if (OF_THE_RULES.test(sentence)) return /\n/.exec(sentence) && this.kept ? '\n' : '';
    const words = new Set(stems(sentence));
    // A quotation that never closes stays: what follows it would lose its beginning.
    const whole = (sentence.match(/["“”]/g)?.length ?? 0) % 2 === 0;
    const quoted = [...sentence.matchAll(/["“]([^"“”]+)["”]/g)].map(([, words]) => spoken(words!));
    // With more than who said it, the sentence also tells what the words brought about.
    const more = stems(sentence.replace(/["“][^"“”]+["”]/g, ' ')).length > 3;
    const back = !more && quoted.length > 0 && quoted.every((words) => words.trim().includes(' ') && this.line.includes(words));
    const known = back || (whole && words.size >= 4 && this.read.some((earlier) => [...words].filter((word) => earlier.has(word)).length / words.size >= SAME));
    if (known) {
      this.dropped += sentence;
      this.subject = this.names.some((name) => sentence.includes(name)) ? sentence : this.subject;
      return /\n/.exec(sentence) && this.kept ? '\n' : '';
    }
    this.read.push(words);
    // One story began with three dashes.
    if (!this.kept) sentence = sentence.replace(/^(\s*)[-–—*_#]{2,}\s*/, '$1');
    this.kept ||= sentence.trim() !== '';
    // Without it nobody knows whose golden tooth it is, or who says the words.
    const who = this.names.some((name) => sentence.replace(/["“][^"“”]+["”]/g, ' ').includes(name)) ? '' : this.subject;
    if (sentence.trim()) this.subject = '';
    return `${who}${sentence}`;
  }
}

/** How many stories back a description counts as told, and how much of it they must hold. */
const TOLD_LATELY = 4;
const ALREADY = 0.5;

/**
 * The log for a small model, without what its stories keep saying. It goes on
 * the way the log goes: a baker who wiped the same table in three stories wiped
 * it in the next ten too, whatever the prompt said against it. The newest story
 * stays whole, and so does all that was said aloud.
 */
export function thinned(told: readonly string[], names: readonly string[], language: Game['language']): string[] {
  const earlier: Array<ReadonlySet<string>> = [];
  return told.map((piece, index) => {
    const at = piece.lastIndexOf('[GM] ');
    if (at < 0) return piece;
    const text = piece.slice(at + 5);
    const known = new Set(earlier.slice(-TOLD_LATELY).flatMap((words) => [...words]));
    earlier.push(new Set(stems(text)));
    if (index === told.length - 1) return piece;
    const kept = sentencesOf(text).flatMap((sentence) => {
      const quotes = sentence.match(/["“][^"“”]+["”]/g) ?? [];
      const around = stems(sentence.replace(/["“][^"“”]+["”]/g, ' '));
      if (around.length < 4 || around.filter((word) => known.has(word)).length / around.length < ALREADY) return [sentence];
      if (quotes.length === 0) return [];
      const speaker = names.find((name) => sentence.includes(name));
      return [`${quotes.join(' ')}${speaker ? (language === 'tr' ? ` diyor ${speaker}.` : ` says ${speaker}.`) : ''}`];
    });
    return `${piece.slice(0, at + 5)}${kept.join(' ')}\n`;
  });
}

/** Turns of phrase of the last stories, which a small model otherwise puts into every one that follows. */
export function wornPhrases(game: Game): string[] {
  const names = new Set(game.party.flatMap(({ build }) => stems(build.name)));
  const seen = new Map<string, { phrase: string; stories: Set<number> }>();
  for (const [index, story] of narrations(game).slice(-WORN_STORIES).entries()) {
    // What people say aloud may come back.
    for (const sentence of sentencesOf(story.replace(/["“][^"”]*["”]/g, ' '))) {
      const words = sentence.match(/[\p{L}'’]+/gu) ?? [];
      for (let at = 0; at + 1 < words.length; at += 1) {
        const pair = words.slice(at, at + 2);
        const key = pair.map((word) => word.toLowerCase().slice(0, 5));
        if (key.some((stem) => stem.length < 3 || SMALL.has(stem) || names.has(stem))) continue;
        const entry = seen.get(key.join(' ')) ?? { phrase: pair.join(' ').toLowerCase(), stories: new Set<number>() };
        entry.stories.add(index);
        seen.set(key.join(' '), entry);
      }
    }
  }
  return [...seen.values()]
    .filter(({ stories }) => stories.size > 1)
    .sort((a, b) => b.stories.size - a.stories.size)
    .slice(0, MOST_WORN)
    .map(({ phrase }) => phrase);
}
/** Words that say nothing about the phrase they stand in. */
const SMALL = new Set(['bir', 'ile', 'için', 'daha', 'ama', 'çok', 'hem', 'her', 'the', 'and', 'with', 'from', 'into', 'your', 'you', 'its', 'his', 'her', 'for']);
const WORN_STORIES = 5;
const MOST_WORN = 8;

/** A magic item is handed over by its index, which the model leaves out: the one its story named, or else the first. */
export function withOffer(game: Game, name: string, args: unknown): unknown {
  const { find: id, index } = (args ?? {}) as { find?: unknown; index?: unknown };
  const find = name === 'give_items' && id !== undefined ? game.pendingFinds.find((entry) => entry.id === id) : undefined;
  if (!find) return args;
  if (!find.offers) return find.tier !== 'gear' ? { name: find.what.slice(0, 40), ...(args as object), index: undefined } : args;
  const plain = (text: unknown): string => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const within = (text: string): string[] => find.offers!.filter((offer) => text.includes(offer.replace(/(?:-plus)?-\d+$/, '')));
  const named = within(plain((args as { name?: unknown }).name));
  const told = within(plain(narrations(game).slice(-2).join(' ')));
  // The players go by the name they have read, whatever index the model writes beside it.
  const [sure] = named.length > 0 ? named : told.length === 1 ? told : [];
  return { ...(args as object), index: sure ?? (find.offers.includes(String(index)) ? index : (told[0] ?? find.offers[0])) };
}

const ROLL_NAME = '(?:Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma|Athletics|Acrobatics|Sleight of Hand|Stealth|Arcana|History|Investigation|Nature|Religion|Animal Handling|Insight|Medicine|Perception|Survival|Deception|Intimidation|Performance|Persuasion)';
const ROLL_NAMES = new RegExp(`\\s*\\((?:${ROLL_NAME}|Güç|Kuvvet|Çeviklik|Dayanıklılık|Zek[âa]|Bilgelik|İrfan|Karizma|İnceleme|Algı|Sezgi|Atletizm|Akrobasi|Gizlilik|İkna|Aldatma|Gözdağı)(?!\\p{L})[^)]*(?:\\)|…$)`, 'giu');
const ROLL_TALK = /kabiliyet denemesi|ability check|saving throw|(?:zek[âa]|irfan|bilgelik|karizma|çeviklik)(?: veya \p{L}+)? kullan/iu;

/** Options in the players' words: no rules terms, and none that says nothing ("Tavi: ...") or was cut off half way. */
export function plainOptions(options: readonly string[]): string[] {
  return options.map((option) => option.replace(ROLL_NAMES, '')).filter((option) => !ROLL_TALK.test(option) && !TOLD_ABOUT.test(option) && !/(?:\.{3}|…)$/u.test(option));
}

/** A line that has something to do with buying or selling. A plain question opened a shop on a harbour master. */
const TRADING = /(?<!\p{L})(?:sat|al(?:ayım|acağ|mak|abilir|ıyorum)|kaça|fiyat|ücret|para|altın(?![ad])|göster|mal(?!um)|dükk|alışveriş|isti|neler? var|buy|sell|price|cost|how much|wares|shop|stall|show me|for sale|trade|want|need)/iu;
export const speaksOfTrade = (line: string): boolean => TRADING.test(line);

/** "Flail'imi Zehra'ya satıyorum": the sale is settled by the words themselves, which a model with the wares before it denied every time. */
const SELLING = /(?<!\p{L})(?:sat(?:ıyor|ayım|arım|mak ist)|i(?:'ll| will| am|'m)? sell)/iu;
export const sells = (line: string): boolean => SELLING.test(line) && !line.includes('?');
export const sellsByName = (line: string, things: readonly string[]): boolean =>
  sells(line) && things.length > 0 && things.every((thing) => lowered(line).includes(thing.replaceAll('-', ' ')));

/** An option told about a character ("Tavi parçayı bırakabilir") is no option in the player's words. */
const TOLD_ABOUT = /\p{L}[ae]bilir(?:siniz)?\.?$/u;

/** Asking the way is not yet walking it: the party was moved by a question about the road. */
const WAY_ASKED = /nasıl (?:gid|ulaş|var)|yolu(?:nu)? (?:nere|sor|göster|tarif)|yol(?:u)? soru|how (?:do|can) (?:i|we) (?:get|reach)|which way|the way to \S+\?/iu;
export const asksTheWay = (line: string): boolean => WAY_ASKED.test(line);
