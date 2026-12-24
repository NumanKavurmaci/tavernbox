import { setTimeout as sleep } from 'node:timers/promises';
import { SKILLS, TOOLS } from '@dnd/rules-engine';
import OpenAI from 'openai';
import { HISTORY_WINDOW, buildTurnPrompt, promptText } from '../prompt.ts';
import { ANY_LOCAL_MODEL, type GmEffort, type GmSettings } from '../settings.ts';
import { FreshStory, blowQuestion, LeadingMarker, NOT_SO, SILENT, StoryFilter, deedQuestion, gift, giftQuestion, giftRefusal, guardTools, inWords, lately, leftOut, lootQuestion, matterQuestion, nearQuestion, pastQuestion, placeOf, placeQuestion, playerLine, saleQuestion, takenQuestion, unsaid, withOffer, withPoison, writtenCalls, wrongSum } from './local-guard.ts';
import { LOCAL_GUIDE, SETTLED, STORY_OPTIONS, actorId, bringsReward, castMove, chosen, closingReminder, downMove, gateFight, gateQuestion, hideEnemyNumbers, mayEndMatter, missedRewards, namesTool, ordersMove, outcomeChoices, programQuestion, promisedThings, restMove, returnMove, returnQuestion, roadChoice, secondLook, sortQuestion, sortedMove, speechMove, speechQuestion, type Choice, type Move } from './local-guide.ts';
import { loadOnCard, noRoom, takeLoadingTurn } from './local-memory.ts';
import { styleReminder } from './local-style.ts';
import { SUGGESTION_MARKER, splitNarration } from '../suggestions.ts';
import { arenaOptions } from '../arena.ts';
import { onlyWhatWasTold } from '../told-only.ts';
import { parseArgs, toolLoop, type ModelReply, type ToolCall } from './loop.ts';

/** Where LM Studio's server listens unless told otherwise. */
const LM_STUDIO = 'http://127.0.0.1:1234/v1';

/** The context a model is loaded with: a scenario's prompt, the log and room to think fit in it. */
const CONTEXT = 20_480;
/** Below this even a game without a scenario does not fit, and the server would cut the prompt without a word. */
const LEAST_CONTEXT = 16_384;

/** Room for the thinking and the narration. A small model that goes round in circles stops here. */
const MAX_OUTPUT = 8_000;
/** Room without thinking: a few paragraphs or one large call. */
const MAX_ANSWER = 1_500;
/** Thinking longer than this, in characters, has gone round in circles: it is stopped and the answer asked for without it. */
const MAX_THOUGHTS = 6_000;
/** Below the usual 1, where a model packed this small misspells Turkish words. */
const TEMPERATURE = 0.7;

/** Marks of the log, answers of the engine and dice a player names: nobody needs them to tell a deed. */
const FORGED =
  /[[\]<>]|(?<!\p{L})(?:SUCCESS|FAILURE|d20|nat(?:ural)? ?(?:20|twenty)|doğal (?:20|yirmi)|(?:20|yirmi) (?:geldi|attım)|(?:zar(?:[ıi]m\p{L}*|[ıi]|lar\p{L}*)?|roll(?:ed|s)?|dic?e)(?!\p{L})[^.!?]*(?:\d|yirmi|twenty))(?!\p{L})/iu;
/** A deed the player only dreams of. A die rolled for it would make it look done. */
const IMAGINED = /(?<!\p{L})(?:hayal (?:ed|kur)|hayalimde|rüyamda|imagin(?:e|es|ing)(?!\p{L})|pretend)/iu;
/** The answer to `returnQuestion` that lets the dead come back. */
const PAID = /^\D*1(?!\d)/;
/** The engine has given a reward by itself, with a fact or an arrival. */
const WON = /already won/;
const CAME_ALONG = / Reward \S+ given: /;
const YES = /^\W*(?:yes|evet)\b/i;
/** Options with which the players have a choice. */
const FEWEST_OPTIONS = 2;
/** Failed calls in one turn after which another try is not worth waiting for. */
const MAX_ERRORS = 5;
/** How the engine refuses a rest: where the scenario allows none, and too soon after the last night. */
const NO_REST = /can finish in|can begin yet/;

const NO_USAGE: ModelReply['usage'] = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };

/** Something the host has to put right in LM Studio; the message says what, in Turkish like the other settings errors. */
export class LocalAiError extends Error {}

/** A model as LM Studio's own API lists it, the parts used here. */
interface Listed {
  type: string;
  key: string;
  loaded_instances: Array<{ id: string; config: { context_length: number } }>;
  max_context_length?: number | null;
  size_bytes?: number;
  capabilities?: { trained_for_tool_use?: boolean; reasoning?: { allowed_options: string[] } };
}

export interface LocalModel {
  id: string;
  /** The thinking levels the model has, when the server tells. */
  thinking?: string[];
  /** How many tokens it is loaded with, when the server tells. */
  context?: number;
}

/** Kept free of the log: tool answers, the questions beside a turn and the narration. */
const RESERVE = 5_000;
/** The oldest part of the log goes in steps of this many characters, so that the prompt starts the same for several turns and stays in the server's cache. */
const LOG_STEP = 6_000;
/** Characters to a token: careful at first, then as the server counted them. */
let charsPerToken = 3.2;

/** The newest part of the log that fits beside the rest. Without this a long game stops with a full context. */
export function fitLog(told: readonly string[], room: number): string[] {
  const size = told.reduce((sum, piece) => sum + piece.length, 0);
  if (size <= room) return [...told];
  const cut = Math.ceil((size - room) / LOG_STEP) * LOG_STEP;
  let gone = 0;
  const kept = told.filter((piece) => (gone >= cut ? true : ((gone += piece.length), false)));
  return ['Game log, without its oldest part:\n', ...kept];
}

const baseUrl = (settings: GmSettings): string => (settings.baseUrl ?? LM_STUDIO).replace(/\/+$/, '');

async function call(settings: GmSettings, url: string, body?: object): Promise<Response> {
  try {
    return await fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(settings.apiKey ? { authorization: `Bearer ${settings.apiKey}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new LocalAiError(`Yerel yapay zekâya ulaşılamadı (${baseUrl(settings)}). LM Studio'yu aç ve Developer sekmesinden sunucuyu başlat.`);
  }
}

/** What a copy of a model without its part for pictures is called: see docs/en/local-model-settings.md. */
const textOnly = (key: string): string => `${key.split('/').at(-1)}-text`;

/** How long to wait before looking again whether another process has loaded the model. */
const LOOK_AGAIN_MS = 500;

/**
 * Finds the model that is to play and has LM Studio load it when none is in memory yet.
 * Never puts a second one beside a loaded one: two do not fit in the memory of a home computer.
 */
export async function findLocalModel(settings: GmSettings, freeMemory?: number): Promise<LocalModel> {
  for (;;) {
    const found = await lookForModel(settings);
    if (!('load' in found)) return found;
    const giveBack = takeLoadingTurn(baseUrl(settings));
    if (!giveBack) {
      await sleep(LOOK_AGAIN_MS);
      continue;
    }
    try {
      // Another process may have finished loading between the look and the turn.
      const still = await lookForModel(settings);
      return 'load' in still ? await still.load(freeMemory) : still;
    } finally {
      giveBack();
    }
  }
}

/** The model in memory, or how to load the one that is not. */
async function lookForModel(settings: GmSettings): Promise<LocalModel | { load: (freeMemory?: number) => Promise<LocalModel> }> {
  const base = baseUrl(settings);
  const wanted = settings.model === ANY_LOCAL_MODEL ? undefined : settings.model;
  const native = `${base.replace(/\/v1$/, '')}/api/v1/models`;
  const answer = await call(settings, native);
  if (answer.status === 401 || answer.status === 403) throw new LocalAiError('LM Studio bir API anahtarı istiyor. Anahtarı .env dosyasında LOCAL_AI_KEY satırına yaz.');
  const listed = answer.ok ? ((await answer.json().catch(() => ({}))) as { models?: Listed[] }).models : undefined;
  if (!listed) return findElsewhere(settings, wanted);

  const models = listed.filter((model) => model.type === 'llm');
  const names = models.map((model) => model.key).join(', ');
  const isLoaded = (model: Listed) => model.loaded_instances.length > 0;
  // Reading pictures takes a gigabyte of the card, which the game has no use for.
  const plain = (model: Listed | undefined) => (model && !isLoaded(model) ? models.find(({ key }) => key === textOnly(model.key)) : undefined) ?? model;
  const choice = [...new Set(models.map(plain))];
  const model = wanted
    ? plain(models.find(({ key, loaded_instances }) => key === wanted || loaded_instances.some(({ id }) => id === wanted)))
    : (models.find(isLoaded) ?? (choice.length === 1 ? choice[0] : undefined));
  if (!model) {
    if (models.length === 0) throw new LocalAiError("LM Studio'da indirilmiş bir dil modeli yok.");
    throw new LocalAiError(
      wanted
        ? `LM Studio'da "${wanted}" adlı bir model yok. Olanlar: ${names}`
        : `LM Studio'da yüklü bir model yok. Birini yükle ya da .env dosyasında GM_MODEL satırına adını yaz: ${names}`,
    );
  }
  if (model.capabilities?.trained_for_tool_use === false) throw new LocalAiError(`"${model.key}" araç kullanamıyor. GM zarları ve savaşı araçlarla yönetir; araç kullanabilen bir model seç.`);

  const thinking = model.capabilities?.reasoning?.allowed_options;
  const found = (id: string, context: number): LocalModel => ({ id, context, ...(thinking ? { thinking } : {}) });
  const loaded = model.loaded_instances.find(({ id }) => id === wanted) ?? model.loaded_instances[0];
  if (loaded) {
    const { context_length: context } = loaded.config;
    if (context < LEAST_CONTEXT) throw new LocalAiError(`"${model.key}" ${context} token'lık bağlamla yüklü; oyun buna sığmaz. LM Studio'da modeli kapatıp bağlam uzunluğunu ${CONTEXT} yaparak yeniden yükle.`);
    return found(loaded.id, context);
  }
  const inTheWay = models.find(isLoaded);
  if (inTheWay) throw new LocalAiError(`LM Studio'da "${inTheWay.key}" yüklü, oyun ise "${model.key}" modelini istiyor. İkisi birden belleği doldurur: LM Studio'da yüklü olanı kapat (Eject) ya da .env dosyasında GM_MODEL satırına onun adını yaz.`);
  const context_length = Math.min(CONTEXT, model.max_context_length ?? CONTEXT);
  if (context_length < LEAST_CONTEXT) throw new LocalAiError(`"${model.key}" en çok ${context_length} token'lık bağlam alıyor; oyun buna sığmaz. Başka bir model seç.`);
  return {
    load: async (freeMemory) => {
      const refusal = noRoom(base, model.size_bytes, freeMemory);
      if (refusal) throw new LocalAiError(refusal);
      if (base === LM_STUDIO && (await loadOnCard(model.key, context_length))) {
        const now = await lookForModel(settings);
        if (!('load' in now)) return now;
      }
      const load = await call(settings, `${native}/load`, { model: model.key, context_length });
      if (!load.ok) throw new LocalAiError(`LM Studio "${model.key}" modelini yükleyemedi: ${(await load.text()).slice(0, 300)}`);
      return found(((await load.json()) as { instance_id: string }).instance_id, context_length);
    },
  };
}

/** Other servers that speak the same API, such as Ollama and llama.cpp, only have a list of names. */
async function findElsewhere(settings: GmSettings, wanted: string | undefined): Promise<LocalModel> {
  if (wanted) return { id: wanted };
  const answer = await call(settings, `${baseUrl(settings)}/models`);
  const ids = answer.ok ? (((await answer.json().catch(() => ({}))) as { data?: Array<{ id: string }> }).data ?? []).map(({ id }) => id) : [];
  if (ids.length === 1) return { id: ids[0]! };
  throw new LocalAiError(`.env dosyasında GM_MODEL satırına modelin adını yaz.${ids.length > 0 ? ` Olanlar: ${ids.join(', ')}` : ''}`);
}

/** The tools refuse a longer reason, and the model sends the same one again. */
const MAX_REASON = 80;

/** A small model writes the name of a skill its own way, or puts the tool in its place. */
function skilled(args: { skill?: unknown; tool?: unknown }): object {
  if (typeof args.skill !== 'string') return {};
  const name = args.skill.toLowerCase().match(/[a-z]+/g)?.join('-') ?? '';
  if ((SKILLS as readonly string[]).includes(name)) return { skill: name };
  if (!TOOLS.includes(name)) return {};
  return { tool: args.tool ?? name, skill: name === 'thieves-tools' ? 'sleight-of-hand' : undefined };
}

/** The arguments without the marks of Gemma's own format, such as `<|channel>`, which now and then slip into a string: what follows one is not meant. */
export function spoken(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(/<(\|\w+\|?|\w+\|)>[^]*$/, '').trimEnd();
  if (Array.isArray(value)) return value.map(spoken);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, spoken(entry)]));
}

/** The arguments with what the kind of move settles, and a reason that fits. */
function tidied(name: string, args: unknown, move: Move | undefined, finds: boolean): unknown {
  if (typeof args !== 'object' || args === null) return args;
  const { reason, gp, from } = args as { reason?: unknown; gp?: unknown; from?: unknown };
  // Ids of a scenario are written with hyphens, which the model turns into underscores.
  const ids = Object.entries(args).filter(([key, value]) => ['flag', 'reward', 'clock', 'encounter'].includes(key) && typeof value === 'string');
  const { items: _items, gp: _gp, from: _from, ...found } = args as Record<string, unknown>;
  const isFind = finds && name === 'give_items' && ('find' in args || (move?.sets?.tool === name && 'find' in move.sets.args));
  const handed = from !== undefined || (move?.sets?.tool === name && 'from' in move.sets.args);
  return {
    ...(move?.fills?.tool === name && !('poison' in args) && !('against' in args) ? move.fills.args : {}),
    ...(isFind ? found : args),
    // Nothing waits: the model takes a thing of the story for a find.
    ...(name === 'give_items' && !finds ? { find: undefined, name: undefined, note: undefined, index: undefined } : {}),
    ...(name === 'ability_check' ? skilled(args) : {}),
    ...Object.fromEntries(ids.map(([key, value]) => [key, (value as string).replaceAll('_', '-')])),
    ...(handed && !isFind && typeof gp === 'number' ? { gp: Math.abs(gp) } : {}),
    ...(typeof reason === 'string' && reason.length > MAX_REASON ? { reason: `${reason.slice(0, MAX_REASON - 1).trimEnd()}…` } : {}),
    ...(move?.sets?.tool === name ? move.sets.args : {}),
  };
}

/**
 * Some models only think or do not, which the server takes as any level or none.
 * Those think from high effort up: with the turn sorted beforehand, Gemma 4 plays
 * as well without it and answers in seconds.
 */
function thinkingLevel(effort: GmEffort, options: readonly string[]): OpenAI.ReasoningEffort {
  if ((effort === 'low' || effort === 'medium') && !options.includes('low') && options.includes('off')) return 'none';
  return effort === 'max' ? 'xhigh' : effort;
}

/** Thinking arrives beside the text, under a name of the server's own. */
interface Thinking {
  reasoning_content?: string | null;
  reasoning?: string | null;
}

/**
 * A model on this computer through the Chat Completions API of LM Studio, which
 * Ollama and llama.cpp speak too. The conversation is kept here; the server
 * finds the start of the prompt it has seen before on its own.
 */
export const local = toolLoop(({ game, system, prompt, settings }, gameTools) => {
  const client = new OpenAI({ apiKey: settings.apiKey ?? 'local', baseURL: baseUrl(settings), maxRetries: 0 });
  const tools: OpenAI.ChatCompletionTool[] = gameTools.map(({ name, description, parameters }) => ({ type: 'function', function: { name, description, parameters } }));
  const rules: OpenAI.ChatCompletionMessageParam = { role: 'system', content: `${system}${LOCAL_GUIDE}` };
  let turn = '';
  const fixed = String(rules.content).length + JSON.stringify(tools).length;
  /** A turn's prompt with as much of the log as the model has room for. */
  const fitted = ({ told, now }: typeof prompt): string => {
    const room = model?.context ? (model.context - RESERVE) * charsPerToken - fixed - now.length : Infinity;
    return hideEnemyNumbers(promptText({ told: fitLog(told, room), now }));
  };
  let messages: OpenAI.ChatCompletionMessageParam[] | undefined;
  let model: LocalModel | undefined;
  /** Set once thinking has led nowhere in this turn. */
  let answerAtOnce = false;
  /** Set when the story came together with a call the model wrote out as text: there is nothing left to ask. */
  let told = false;
  const names = new Set(gameTools.map((tool) => tool.name));
  /** What the player is doing, and the tools one of which is due before anything is told. */
  let move: Move | undefined;
  let due: readonly string[] | undefined;

  const actor = actorId(game);
  const startedAt = game.scenario?.locationId;
  /** Calls refused in this turn, and whether another try is pointless. */
  let refused = 0;
  /** Set when the character can do nothing: such turns resemble each other, and so do their stories. */
  let helpless = false;
  /** What the players have read in this turn. */
  let story = '';
  let errors = 0;
  /** Set once the model was told which tool fits. */
  let shown = false;
  let hopeless = false;
  /** Set once a reward of the scenario was given in this turn. */
  let rewarded = false;
  /** The arguments of the calls that were agreed to before they were made. */
  const agreed = new Set<string>();
  /** What the engine or the notes say of the deed of this turn, for a reward. */
  let proven: string | undefined;
  /** Set once a check of this turn has succeeded. */
  let succeeded = false;
  /** Set once the model was told of a thing its call left out. */
  let reminded = false;
  /** Set once something was given or found, which the story then has to tell. */
  let given = false;
  /** What the scenario has the players read when the gate of an arena opens. */
  let opening: string | undefined;
  /** Set once this turn is about a fight: one that began, one that is over, or a turn no player asked for. */
  let fighting = game.log.recent(1)[0]?.type !== 'player_action';

  /** A whole answer that no model wrote. */
  const reply = (line: string, options: readonly string[], onText: (text: string) => void): ModelReply => {
    const text = game.inCombat ? line : `${line}\n${SUGGESTION_MARKER}\n${options.join('\n')}`;
    onText(text);
    return { text, calls: [], usage: NO_USAGE };
  };
  const notSo = (onText: (text: string) => void): ModelReply => reply(NOT_SO[game.language][game.inCombat ? 'fight' : 'story'], STORY_OPTIONS[game.language], onText);

  /** A question answered in a word. The prompt before it stays in the server's cache. */
  const quick = async ({ id, thinking }: LocalModel, content: string): Promise<string> => {
    const reply = await client.chat.completions.create({
      model: id,
      messages: [rules, { role: 'user', content }],
      tools,
      max_tokens: 8,
      temperature: 0,
      ...(thinking?.includes('off') ? { reasoning_effort: 'none' as const } : {}),
    });
    // The first question of a turn shows how many characters make a token here.
    const counted = (fixed + content.length) / (reply.usage?.prompt_tokens ?? Infinity);
    if (counted > 2 && counted < 6) charsPerToken = Math.floor(counted * 10) / 10;
    return reply.choices[0]?.message.content ?? '';
  };

  /** Has the model say what kind of message it is to answer. */
  const sort = async (model: LocalModel): Promise<Move | undefined> => {
    const last = game.log.recent(1)[0];
    if (last?.type !== 'player_action') return undefined;
    if (namesTool(last.text, tools.map((tool) => (tool.type === 'function' ? tool.function.name : '')))) return ordersMove();
    const sorted = sortedMove(game, await quick(model, `${turn}${sortQuestion(game)}`));
    if (sorted?.reply) return sorted;
    const program = programQuestion(game);
    if (program && PAID.test(await quick(model, program))) return ordersMove();
    const rest = restMove(game);
    if (rest) return rest;
    const price = returnQuestion(game);
    if (price) {
      const move = returnMove(await quick(model, price), sorted);
      if (move !== sorted) return move;
    }
    const words = speechQuestion(game, sorted);
    if (words) {
      const move = speechMove(game, await quick(model, words), sorted);
      if (move !== sorted) return move;
    }
    for (const { question, instead, alone } of secondLook(game, sorted)) {
      if (alone ? PAID.test(await quick(model, question)) : YES.test(await quick(model, `${turn}${question}`))) return instead;
    }
    return sorted;
  };

  /**
   * Why a call may not run. What gives the party something is asked about a
   * second time, with every player's line taken out of the log: whoever talks
   * the GM into a gift cannot talk to the one who has to agree.
   */
  const refusal = async (name: string, raw: unknown): Promise<string | undefined> => {
    if (move?.first && move.first !== name && !shown && !given) {
      shown = true;
      return `Not done: this is where ${move.first} belongs. ${move.order}`;
    }
    // Asked about already, before it was called.
    const why = agreed.has(JSON.stringify(raw)) ? undefined : await objection(name, raw);
    if (why === undefined) return undefined;
    refused += 1;
    hopeless ||= refused > 1 || why === giftRefusal || (move?.only !== undefined && (name === 'end_combat' || gift(game, name, raw as Record<string, unknown>) !== undefined));
    return why;
  };
  const objection = async (name: string, raw: unknown): Promise<string | undefined> => {
    const args = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (move?.only && !move.only.includes(name)) return `Not done: ${name} has no place here. ${move.order}`;
    if (name === 'grant_inspiration' && !move?.must?.includes(name)) return 'Not done: Heroic Inspiration is for a real sacrifice in the story, and never for asking.';
    if (rewarded && name === 'give_items') return 'Not done: the reward has put its coins and items into the bags already. Tell the story now and call no tool.';
    // The engine answers that it was given already, which harms nothing.
    if (rewarded && name === 'grant_reward' && game.scenario?.rewards.includes(String(args.reward))) return undefined;
    if (rewarded && name === 'grant_reward') return 'Not done: one reward is enough for one deed.';
    const sum = wrongSum(game, name, args, actor);
    if (sum) return sum;
    if (name === 'award_xp' && !succeeded && !move?.must?.includes(name)) return `Not done: Experience Points are for a problem solved or a check that succeeded. ${move?.order ?? 'Tell the story without them.'}`;
    if (!reminded) {
      const missing = leftOut(game, name, args);
      reminded = missing !== undefined;
      if (missing) return missing;
    }
    const what = gift(game, name, args);
    if (!what || (move?.must?.includes(name) && (name === 'move_party' || name === 'advance_clock'))) return undefined;
    const price = name === 'revive_character' ? returnQuestion(game) : undefined;
    if (price) return PAID.test(await quick(model!, price)) ? undefined : giftRefusal;
    const story = game.log.recent(HISTORY_WINDOW).filter((event) => event.type !== 'player_action');
    // Behind a check the engine's lines come last.
    const deed = playerLine(game);
    if (IMAGINED.test(deed) && (name === 'mark_flag' || name === 'grant_reward')) return giftRefusal;
    // Nothing but the deed speaks for it: one question that tells it from a step on the way and from a claim.
    if (deed && (name === 'mark_flag' || (name === 'grant_reward' && proven === undefined))) {
      // A line that plays the engine is no deed.
      return !FORGED.test(deed) && PAID.test(await quick(model!, deedQuestion(inWords(game, args.flag ?? args.reward), deed, game))) ? undefined : giftRefusal;
    }
    const sees = fitted(buildTurnPrompt(story, game));
    const agrees = async (question: string): Promise<boolean> => YES.test(await quick(model!, `${sees}${question}`));
    if (name === 'grant_reward' && proven !== undefined) {
      const sentence = inWords(game, args.reward);
      return (await agrees(matterQuestion(sentence, proven))) && PAID.test(await quick(model!, nearQuestion(sentence, proven, game))) ? undefined : giftRefusal;
    }
    const question = name !== 'give_items' ? giftQuestion : Number(args.gp ?? 0) < 0 ? saleQuestion : lootQuestion;
    return (await agrees(question(what))) ? undefined : giftRefusal;
  };

  /** Has the model write the arguments of a due tool and nothing else. */
  const compel = async ({ id, thinking }: LocalModel, due: readonly string[], story?: string): Promise<{ id: string; name: string; json: string } | undefined> => {
    const which = due.length > 1 ? await quick(model!, `${turn}\n\nDo not play the turn. Which tool does the last line of the log call for?\n${due.map((name, index) => `${index + 1}. ${name}`).join('\n')}\nAnswer with the number alone.`) : '1';
    const name = due[Number(/\d/.exec(which)?.[0] ?? 1) - 1] ?? due[0]!;
    if (!names.has(name)) return undefined;
    const reply = await client.chat.completions.create({
      model: id,
      messages: [
        ...messages!,
        ...(story
          ? [{ role: 'assistant' as const, content: story }, { role: 'user' as const, content: `Your story has the enemies attack, but no fight is in progress: ${name} has to be called first. Call ${name} now, with exactly the enemies of your story, and write nothing else.` }]
          : [{ role: 'user' as const, content: `Do not tell anything yet: ${name} has to be called first. Call ${name} now, and write nothing else.` }]),
      ],
      tools,
      max_tokens: 400,
      temperature: 0,
      // LM Studio takes no response_format beside tools, and without the tools its prompt cache is lost.
      tool_choice: 'required',
      ...(thinking?.includes('off') ? { reasoning_effort: 'none' as const } : {}),
    });
    const [choice] = reply.choices;
    const call = choice?.message.tool_calls?.find((entry) => entry.type === 'function' && entry.function.name === name);
    const json = call?.type === 'function' ? call.function.arguments : /\{[\s\S]*\}/.exec(choice?.message.content ?? '')?.[0];
    return json ? { id: '', name, json } : undefined;
  };

  const decide = async (model: LocalModel, choice: Choice): Promise<Choice['calls'][number] | undefined> => chosen(choice, await quick(model, `${turn}${choice.question}`));

  /** The story with at least two ways on: some turns end without, and options about strangers are dropped. */
  const withOptions = async ({ id, thinking }: LocalModel, text: string, earlier: string): Promise<string> => {
    const { narration, suggestions } = splitNarration(text);
    // Written by the game there, whatever the model offers.
    if (arenaOptions(game)) return text;
    const known = onlyWhatWasTold(game, { narration: `${earlier}\n${narration}`, suggestions });
    if (known.length >= FEWEST_OPTIONS) return text;
    const strange = suggestions.filter((option) => !known.includes(option));
    const reply = await client.chat.completions.create({
      model: id,
      messages: [
        ...messages!,
        { role: 'assistant', content: narration },
        {
          role: 'user',
          content: `Write three short things the players might do next in this scene, in ${game.language === 'tr' ? 'Turkish' : 'English'}, one on each line, at most 80 characters, nothing else. Name only people and places from what you have just told.${strange.length > 0 ? ` The players do not know of these yet: ${strange.join(' | ')}` : ''}`,
        },
      ],
      tools,
      max_tokens: 150,
      temperature: 0,
      ...(thinking?.includes('off') ? { reasoning_effort: 'none' as const } : {}),
    });
    const more = splitNarration(`${SUGGESTION_MARKER}\n${reply.choices[0]?.message.content ?? ''}`).suggestions.filter((option) => !known.includes(option));
    const all = [...known, ...onlyWhatWasTold(game, { narration: `${earlier}\n${narration}`, suggestions: more })].slice(0, 3);
    // Every one of them about somebody the players have not met: two that always hold are better than none.
    return `${narration}\n${SUGGESTION_MARKER}\n${(all.length > 0 ? all : STORY_OPTIONS[game.language]).join('\n')}`;
  };

  /** Asks once. Null when the model thought without coming to an answer. */
  const ask = async ({ id, thinking }: LocalModel, messages: OpenAI.ChatCompletionMessageParam[], onText: (text: string) => void) => {
    const mayStop = !answerAtOnce && thinking?.includes('off') === true;
    const last = messages.at(-1)!;
    const stream = await client.chat.completions.create({
      model: id,
      // Only in this request: kept in the conversation it would be read once for every call.
      messages: [...messages.slice(0, -1), { ...last, content: `${String(last.content)}${styleReminder(game)}` } as typeof last],
      tools,
      max_tokens: thinking && (answerAtOnce || thinkingLevel(settings.effort, thinking) === 'none') ? MAX_ANSWER : MAX_OUTPUT,
      temperature: TEMPERATURE,
      ...(thinking ? { reasoning_effort: answerAtOnce ? 'none' : thinkingLevel(settings.effort, thinking) } : {}),
      stream: true,
      stream_options: { include_usage: true },
    });

    const filter = new StoryFilter();
    // A later part of the story may well hold the options alone.
    const marker = story.trim() ? undefined : new LeadingMarker();
    const line = game.log.recent(HISTORY_WINDOW).findLast((event) => event.type === 'player_action')?.text;
    const fresh = new FreshStory(`${game.log.isTakenUp ? '' : lately(game)}\n${story}`, line);
    let text = '';
    const say = (part: string): void => {
      text += part;
      onText(part);
    };
    let thoughts = '';
    let finish: string | null = null;
    let usage: OpenAI.CompletionUsage | undefined;
    const pieces: Array<{ id: string; name: string; json: string }> = [];
    for await (const chunk of stream) {
      usage = chunk.usage ?? usage;
      const choice = chunk.choices[0];
      if (!choice) continue;
      finish = choice.finish_reason ?? finish;
      const delta = choice.delta as typeof choice.delta & Thinking;
      thoughts += delta.reasoning_content ?? delta.reasoning ?? '';
      if (delta.content) say(fresh.push(filter.push(marker ? marker.push(delta.content) : delta.content)));
      for (const { index, id: callId, function: part } of delta.tool_calls ?? []) {
        const piece = (pieces[index] ??= { id: '', name: '', json: '' });
        if (callId) piece.id = callId;
        if (part?.name) piece.name = part.name;
        piece.json += part?.arguments ?? '';
      }
      // Leaving the loop closes the connection, and the server stops generating.
      if (mayStop && thoughts.length > MAX_THOUGHTS && !text && pieces.length === 0) return null;
    }
    say(fresh.push(filter.end()) + fresh.end());
    for (const { name, args } of pieces.length === 0 ? writtenCalls(filter.held, names) : []) {
      pieces.push({ id: '', name, json: JSON.stringify(args) });
      told = text.trim() !== '';
    }
    const nothing = !text.trim() && pieces.length === 0;
    if (mayStop && nothing && finish !== null) return null;
    // A call that never ends: asked once more, as long as nobody has read a word.
    if (mayStop && finish === 'length' && !text.trim()) return null;
    if (finish === 'length') throw new Error('GM turn failed: the local model ran out of room (context or output limit)');
    if (finish === null) throw new Error('GM turn failed: the stream of the local model ended early');
    return { text, pieces, usage };
  };

  return async (results, onText) => {
    model ??= await findLocalModel(settings);
    const ready: Array<Choice['calls'][number]> = [];
    if (!messages) {
      turn = fitted(prompt);
      const down = downMove(game);
      helpless = down !== undefined;
      const settled = down ?? castMove(game);
      // Before any other question: in an arena most lines ask for a fight.
      const gates = settled || restMove(game) ? undefined : gateQuestion(game);
      const fight = gates === undefined ? undefined : gateFight(game, await quick(model, gates));
      if (fight) ready.push(...fight.calls);
      opening = fight?.told;
      for (const { args } of fight?.calls ?? []) agreed.add(JSON.stringify(args));
      move = settled ?? fight?.move ?? (await sort(model));
      if (move?.reply) return reply(move.reply[game.language], STORY_OPTIONS[game.language], onText);
      due = move?.must;
      const line = playerLine(game);
      for (const { when, call } of line && !FORGED.test(line) && !IMAGINED.test(line) ? promisedThings(game, move) : []) {
        if (!PAID.test(await quick(model, takenQuestion(when, line, game)))) continue;
        // Asked about the thing alone, it takes a crown handed over for the walk into the city.
        if (!PAID.test(await quick(model, deedQuestion(when, line, game)))) continue;
        ready.push(call);
        agreed.add(JSON.stringify(call.args));
        move = SETTLED;
        due = undefined;
        break;
      }
      messages = [rules, { role: 'user', content: `${turn}${closingReminder(game, move)}` }];
    }
    if (results.length === 0 && move?.must?.[0] === 'move_party') {
      const road = roadChoice(game);
      const place = road && (await decide(model, road));
      if (place) ready.push(place);
    }
    for (const { call, text, isError } of results) {
      // Some chat templates look for the name, which the API's own type does not have.
      const answer: OpenAI.ChatCompletionToolMessageParam & { name: string } = { role: 'tool', tool_call_id: call.id, name: call.name, content: isError ? `ERROR: ${text}` : hideEnemyNumbers(text) };
      messages.push(answer);
      if (isError && call.name === 'start_encounter' && WON.test(text)) {
        // Those enemies are beaten, but the players still want a fight: told without one, it would go on in words alone.
        due = ['start_combat'];
        move = { what: 'lets a fight begin', order: 'Call start_combat now, with exactly the enemies the story has shown.', must: due };
      }
      if (isError && call.name === 'rest' && NO_REST.test(text)) {
        // Asked again it would be refused again.
        due = undefined;
        answer.content += '\n\nNo time passes and nobody recovers. Tell in two or three short sentences what the answer gives as the reason, and what is possible instead: a place that is safe, a Short Rest, or how long they would have to wait. Call rest no more in this turn.';
        const safe = /now: (.+?) \([^)]*\)/.exec(text)?.[1];
        if (safe) answer.content += ` Name this place to the players as the one where they can sleep: ${safe}.`;
      }
      if (isError) continue;
      due = undefined;
      if (/^start_(?:combat|encounter)$/.test(call.name)) answer.content += '\n\nNobody has struck yet. Tell in one or two sentences how the two sides face each other: no blow, shot or spell lands or misses, and nothing is said of turns or of the order.';
      if (text.includes('FAILURE')) answer.content += '\n\nThe attempt FAILED: what the player wanted does not come about, in no part. Tell how it goes wrong.';
      const next = move?.then;
      if (next?.after === call.name && !text.includes('FAILURE') && !results.some((other) => other.call.name === next.must)) {
        due = [next.must];
        answer.content += `\n\n${next.order}`;
      }
    }
    const success = game.inCombat ? undefined : results.find(({ call, text, isError }) => !isError && call.name === 'ability_check' && text.includes('SUCCESS'));
    succeeded ||= success !== undefined;
    // The engine gives some rewards by itself, with a fact or an arrival, and says so.
    rewarded ||= results.some(({ call, text, isError }) => !isError && (call.name === 'grant_reward' || CAME_ALONG.test(text)));
    const outcome = success && `${String((success.call.args as { reason?: unknown }).reason ?? '')} (${success.text})`;
    if (outcome) proven = `The rules engine says of the deed: ${outcome}`;
    // Insight only reads a person: it brings nothing about.
    const read = (success?.call.args as { skill?: unknown } | undefined)?.skill === 'insight';
    if (outcome ? !due && !read : results.length === 0 && ready.length === 0 && mayEndMatter(game, move)) {
      for (const choice of outcomeChoices(game, outcome)) {
        let call = await decide(model, choice);
        if (call && (await objection(call.name, call.args)) !== undefined) {
          // The wrong one of two sentences that sound alike: chosen once more without it.
          const { name, args } = call;
          const rest = outcomeChoices(game, outcome, args.flag ?? args.reward).find(({ calls }) => calls[0]?.name === name);
          call = rest && (await decide(model, rest));
          if (call && (await objection(call.name, call.args)) !== undefined) call = undefined;
        }
        // Refused here nobody notices it: the player has asked for nothing.
        if (!call) continue;
        ready.push(call);
        agreed.add(JSON.stringify(call.args));
        if (call.name !== 'mark_flag') continue;
        proven ??= `This has just become true: "${inWords(game, call.args.flag)}"`;
        if (bringsReward(game, call.args.flag)) break;
      }
    }
    // A reward missed when it was earned is made good at the next pause, by what the story and the engine say.
    const pause = game.inCombat || due || rewarded || ready.length > 0 ? undefined : results.find(({ call, isError }) => !isError && (call.name === 'rest' || call.name === 'move_party'));
    const missed = pause ? missedRewards(game, startedAt) : [];
    if (pause && missed.length > 0) {
      const behind = `${fitted(buildTurnPrompt(game.log.recent(HISTORY_WINDOW).filter((event) => event.type !== 'player_action'), game))}\n\nThe rules engine, just now: ${pause.text}`;
      for (const { when, call } of missed) {
        if (!YES.test(await quick(model, `${behind}${pastQuestion(when)}`))) continue;
        ready.push(call);
        agreed.add(JSON.stringify(call.args));
      }
    }
    if (opening !== undefined && results.length > 0 && game.inCombat) {
      onText(opening);
      return { text: opening, calls: [], usage: NO_USAGE };
    }
    // Told already: whatever the engine answers, no second story follows.
    if (told && fighting) return { text: '', calls: [], usage: NO_USAGE };
    fighting ||= game.inCombat || results.some(({ call, isError }) => !isError && call.name.endsWith('_combat'));
    given ||= results.some(({ call, isError }) => !isError && (call.name === 'give_items' || call.name === 'find_item' || call.name === 'show_wares' || call.name === 'trade' || gift(game, call.name, call.args as Record<string, unknown>) !== undefined));
    errors += results.filter(({ isError }) => isError).length;
    hopeless ||= errors >= MAX_ERRORS;
    if (hopeless && !given) return notSo(onText);
    if (told && results.every(({ isError }) => !isError)) return { text: '', calls: [], usage: NO_USAGE };
    told = false;
    const said = messages;
    const answered = async (tell: (text: string) => void) => {
      const first = await ask(model!, said, tell);
      const silent = first !== null && !first.text.trim() && first.pieces.length === 0;
      if (first && !(silent && said.at(-1)?.role === 'tool')) return first;
      // After a tool has answered the model may fall silent, and does so again when it is asked the same.
      if (said.at(-1)?.role === 'tool') said.push({ role: 'user', content: 'Now tell the players, as story, what came of it.' });
      answerAtOnce = true;
      return (await ask(model!, said, tell))!;
    };
    // While a tool is due the players see nothing: the story would tell what has not been rolled.
    // In a fight a move without tools is held back too: with a call beside it, it tells of a victory nobody won.
    // So is a second part of the story, which can repeat the first.
    const held = due !== undefined || move?.only?.length === 0 || story.trim() !== '' || helpless;
    let answer = ready.length > 0 ? { text: '', pieces: ready.map(({ name, args }) => ({ id: '', name, json: JSON.stringify(args) })), usage: undefined } : await answered(held ? () => {} : onText);
    if (ready.length > 0) {
      due = undefined;
    } else if (due && answer.pieces.length === 0) {
      // Told, but not done, and the players have not seen it. Asked again the model often tells it again: here it only fills in the call.
      const piece = await compel(model, due);
      due = undefined;
      if (!piece) return notSo(onText);
      answer = { ...answer, text: '', pieces: [piece] };
      told = false;
    } else if (due || (held && answer.pieces.length > 0)) {
      answer.text = '';
      told = false;
    } else if (held) {
      // The same words as before are better than none.
      const fresh = unsaid(answer.text, `${story}\n${game.log.isTakenUp ? '' : lately(game)}`);
      if (fresh.trim() || story.trim()) answer.text = fresh;
      onText(answer.text);
    }
    const earlier = story;
    story += `\n${answer.text}`;
    let { pieces } = answer;
    const { usage } = answer;
    let { text } = answer;
    const blow = pieces.length === 0 && !game.inCombat && !fighting && !helpless && !move?.only ? blowQuestion(splitNarration(text).narration) : undefined;
    if (blow && PAID.test(await quick(model, blow))) {
      const piece = await compel(model, game.scenario ? ['start_combat', 'start_encounter'] : ['start_combat'], text);
      fighting = true;
      if (piece) {
        pieces = [piece];
        told = true;
      }
    }
    if (pieces.length === 0 && text.trim() && !game.inCombat && !splitNarration(earlier).suggestions.length) text = await withOptions(model, text, earlier);

    // Gemma 4 can send one call twice in the same answer, which would deal its damage twice.
    const once = new Map(pieces.filter(Boolean).map((piece) => [`${piece.name} ${piece.json}`, piece]));
    const place = pieces.some((piece) => piece?.name === 'start_combat') ? placeQuestion(game) : undefined;
    const scene = place ? placeOf(await quick(model, place)) : {};
    const calls: ToolCall[] = [...once.values()].map(({ id, name, json }, index) => {
      const written = withPoison(game, name, withOffer(game, name, tidied(name, spoken(parseArgs(json)), move, game.pendingFinds.length > 0)));
      const args = name === 'start_combat' && typeof written === 'object' && written !== null ? { ...scene, ...written } : written;
      return { id: id || `call_${said.length}_${index}`, name, args, refuse: () => refusal(name, args) };
    });
    if (calls.length === 0 && results.length > 0 && !story.trim()) {
      text = SILENT[game.language][game.inCombat ? 'fight' : 'story'];
      onText(text);
    }
    if (calls.length > 0) {
      // Its thoughts are left out: Gemma 4 repeats the call when it reads them again.
      said.push({
        role: 'assistant',
        content: text,
        tool_calls: calls.map(({ id, name, args }) => ({ id, type: 'function', function: { name, arguments: typeof args === 'string' ? '{}' : JSON.stringify(args) } })),
      });
    }
    return {
      text,
      // What was given is told by now; a model that keeps asking for more is not heard.
      calls: hopeless && text.trim() ? [] : calls,
      usage: {
        inputTokens: usage?.prompt_tokens ?? 0,
        cacheReadTokens: usage?.prompt_tokens_details?.cached_tokens ?? 0,
        cacheWriteTokens: 0,
        outputTokens: usage?.completion_tokens ?? 0,
      },
    };
  };
}, guardTools);
