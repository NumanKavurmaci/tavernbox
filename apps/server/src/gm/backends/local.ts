import OpenAI from 'openai';
import { HISTORY_WINDOW, buildTurnPrompt, promptText } from '../prompt.ts';
import { ANY_LOCAL_MODEL, type GmEffort, type GmSettings } from '../settings.ts';
import { NOT_SO, StoryFilter, gift, giftQuestion, giftRefusal, guardTools, lootQuestion, unsaid, withOffer, withPoison, writtenCalls, wrongSum } from './local-guard.ts';
import { LOCAL_GUIDE, STORY_OPTIONS, actorId, closingReminder, downMove, harmMove, harmQuestion, hideEnemyNumbers, mayBeHarm, sortQuestion, sortedMove, type Move } from './local-guide.ts';
import { SUGGESTION_MARKER } from '../suggestions.ts';
import { parseArgs, toolLoop, type ModelReply, type ToolCall } from './loop.ts';

/** Where LM Studio's server listens unless told otherwise. */
const LM_STUDIO = 'http://127.0.0.1:1234/v1';

/** The context a model is loaded with: a scenario's prompt, the log and room to think fit in it. */
const CONTEXT = 32_768;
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

const YES = /^\W*(?:yes|evet)\b/i;
/** Failed calls in one turn after which another try is not worth waiting for. */
const MAX_ERRORS = 5;

const NO_USAGE: ModelReply['usage'] = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };

/** Something the host has to put right in LM Studio; the message says what, in Turkish like the other settings errors. */
export class LocalAiError extends Error {}

/** A model as LM Studio's own API lists it, the parts used here. */
interface Listed {
  type: string;
  key: string;
  loaded_instances: Array<{ id: string; config: { context_length: number } }>;
  max_context_length?: number | null;
  capabilities?: { trained_for_tool_use?: boolean; reasoning?: { allowed_options: string[] } };
}

export interface LocalModel {
  id: string;
  /** The thinking levels the model has, when the server tells. */
  thinking?: string[];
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

/** Finds the model that is to play and has LM Studio load it when it is not in memory yet. */
export async function findLocalModel(settings: GmSettings): Promise<LocalModel> {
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
  const model = wanted
    ? models.find(({ key, loaded_instances }) => key === wanted || loaded_instances.some(({ id }) => id === wanted))
    : (models.find(isLoaded) ?? (models.length === 1 ? models[0] : undefined));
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
  const found = (id: string): LocalModel => ({ id, ...(thinking ? { thinking } : {}) });
  const loaded = model.loaded_instances.find(({ id }) => id === wanted) ?? model.loaded_instances[0];
  if (loaded) {
    const { context_length: context } = loaded.config;
    if (context < LEAST_CONTEXT) throw new LocalAiError(`"${model.key}" ${context} token'lık bağlamla yüklü; oyun buna sığmaz. LM Studio'da modeli kapatıp bağlam uzunluğunu ${CONTEXT} yaparak yeniden yükle.`);
    return found(loaded.id);
  }
  const context_length = Math.min(CONTEXT, model.max_context_length ?? CONTEXT);
  if (context_length < LEAST_CONTEXT) throw new LocalAiError(`"${model.key}" en çok ${context_length} token'lık bağlam alıyor; oyun buna sığmaz. Başka bir model seç.`);
  const load = await call(settings, `${native}/load`, { model: model.key, context_length });
  if (!load.ok) throw new LocalAiError(`LM Studio "${model.key}" modelini yükleyemedi: ${(await load.text()).slice(0, 300)}`);
  return found(((await load.json()) as { instance_id: string }).instance_id);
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
  const turn = hideEnemyNumbers(promptText(prompt));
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
  /** Calls refused in this turn, and whether another try is pointless. */
  let refused = 0;
  /** What the players have read in this turn. */
  let story = '';
  let errors = 0;
  /** Set once the model was told which tool fits. */
  let shown = false;
  let hopeless = false;
  /** Set once something was given or found, which the story then has to tell. */
  let given = false;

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
    return reply.choices[0]?.message.content ?? '';
  };

  /** Has the model say what kind of message it is to answer. */
  const sort = async (model: LocalModel): Promise<Move | undefined> => {
    if (game.log.recent(1)[0]?.type !== 'player_action') return undefined;
    const sorted = sortedMove(game, await quick(model, `${turn}${sortQuestion(game)}`));
    return mayBeHarm(game, sorted) && YES.test(await quick(model, `${turn}${harmQuestion}`)) ? harmMove(game) : sorted;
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
    const why = await objection(name, raw);
    if (why === undefined) return undefined;
    refused += 1;
    hopeless ||= refused > 1 || why === giftRefusal || (move?.only !== undefined && (name === 'end_combat' || gift(name, raw as Record<string, unknown>) !== undefined));
    return why;
  };
  const objection = async (name: string, raw: unknown): Promise<string | undefined> => {
    const args = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    if (move?.only && !move.only.includes(name)) return `Not done: ${name} has no place here. ${move.order}`;
    if (name === 'grant_inspiration' && !move?.must?.includes(name)) return 'Not done: Heroic Inspiration is for a real sacrifice in the story, and never for asking.';
    const sum = wrongSum(game, name, args, actor);
    if (sum) return sum;
    const what = gift(name, args);
    if (!what || (move?.must?.includes(name) && (name === 'move_party' || name === 'advance_clock'))) return undefined;
    const story = game.log.recent(HISTORY_WINDOW).filter((event) => event.type !== 'player_action');
    const answer = await quick(model!, `${hideEnemyNumbers(promptText(buildTurnPrompt(story, game)))}${(name === 'give_items' ? lootQuestion : giftQuestion)(what)}`);
    return YES.test(answer) ? undefined : giftRefusal;
  };

  /** Has the model write the arguments of a due tool and nothing else. */
  const compel = async ({ id, thinking }: LocalModel, due: readonly string[]): Promise<{ id: string; name: string; json: string } | undefined> => {
    const which = due.length > 1 ? await quick(model!, `${turn}\n\nDo not play the turn. Which tool does the last line of the log call for?\n${due.map((name, index) => `${index + 1}. ${name}`).join('\n')}\nAnswer with the number alone.`) : '1';
    const name = due[Number(/\d/.exec(which)?.[0] ?? 1) - 1] ?? due[0]!;
    if (!names.has(name)) return undefined;
    const reply = await client.chat.completions.create({
      model: id,
      messages: [...messages!, { role: 'user', content: `Do not tell anything yet: ${name} has to be called first. Call ${name} now, and write nothing else.` }],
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

  /** Asks once. Null when the model thought without coming to an answer. */
  const ask = async ({ id, thinking }: LocalModel, messages: OpenAI.ChatCompletionMessageParam[], onText: (text: string) => void) => {
    const mayStop = !answerAtOnce && thinking?.includes('off') === true;
    const stream = await client.chat.completions.create({
      model: id,
      messages,
      tools,
      max_tokens: thinking && (answerAtOnce || thinkingLevel(settings.effort, thinking) === 'none') ? MAX_ANSWER : MAX_OUTPUT,
      temperature: TEMPERATURE,
      ...(thinking ? { reasoning_effort: answerAtOnce ? 'none' : thinkingLevel(settings.effort, thinking) } : {}),
      stream: true,
      stream_options: { include_usage: true },
    });

    const story = new StoryFilter();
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
      if (delta.content) say(story.push(delta.content));
      for (const { index, id: callId, function: part } of delta.tool_calls ?? []) {
        const piece = (pieces[index] ??= { id: '', name: '', json: '' });
        if (callId) piece.id = callId;
        if (part?.name) piece.name = part.name;
        piece.json += part?.arguments ?? '';
      }
      // Leaving the loop closes the connection, and the server stops generating.
      if (mayStop && thoughts.length > MAX_THOUGHTS && !text && pieces.length === 0) return null;
    }
    say(story.end());
    for (const { name, args } of pieces.length === 0 ? writtenCalls(story.held, names) : []) {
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
    if (!messages) {
      move = downMove(game) ?? (await sort(model));
      if (move?.reply) return reply(move.reply[game.language], STORY_OPTIONS[game.language], onText);
      due = move?.must;
      messages = [rules, { role: 'user', content: `${turn}${closingReminder(game, move)}` }];
    }
    for (const { call, text, isError } of results) {
      // Some chat templates look for the name, which the API's own type does not have.
      const answer: OpenAI.ChatCompletionToolMessageParam & { name: string } = { role: 'tool', tool_call_id: call.id, name: call.name, content: isError ? `ERROR: ${text}` : hideEnemyNumbers(text) };
      messages.push(answer);
      if (isError) continue;
      due = undefined;
      if (text.includes('FAILURE')) answer.content += '\n\nThe attempt FAILED: what the player wanted does not come about, in no part. Tell how it goes wrong.';
      const next = move?.then;
      if (next?.after === call.name && !text.includes('FAILURE') && !results.some((other) => other.call.name === next.must)) {
        due = [next.must];
        answer.content += `\n\n${next.order}`;
      }
    }
    given ||= results.some(({ call, isError }) => !isError && (call.name === 'give_items' || call.name === 'find_item' || gift(call.name, call.args as Record<string, unknown>) !== undefined));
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
    const held = due !== undefined || move?.only?.length === 0 || story.trim() !== '';
    let answer = await answered(held ? () => {} : onText);
    if (due && answer.pieces.length === 0) {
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
      answer.text = unsaid(answer.text, story);
      onText(answer.text);
    }
    story += `\n${answer.text}`;
    const { text, pieces, usage } = answer;

    // Gemma 4 can send one call twice in the same answer, which would deal its damage twice.
    const once = new Map(pieces.filter(Boolean).map((piece) => [`${piece.name} ${piece.json}`, piece]));
    const calls: ToolCall[] = [...once.values()].map(({ id, name, json }, index) => {
      const args = withPoison(game, name, withOffer(game, name, tidied(name, parseArgs(json), move, game.pendingFinds.length > 0)));
      return { id: id || `call_${said.length}_${index}`, name, args, refuse: () => refusal(name, args) };
    });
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
