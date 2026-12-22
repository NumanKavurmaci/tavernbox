import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fixedRng } from '@dnd/rules-engine';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventLog } from '../../event-log.ts';
import { Game } from '../../game.ts';
import { unsavedParty } from '../../party-save.ts';
import { GameStore } from '../../store.ts';
import { runGmTurn } from '../gm.ts';
import type { GmProvider } from '../settings.ts';
import { gmToolNames } from '../tools.ts';

/**
 * Runs a whole GM turn through each plain API against a local server that
 * answers in that provider's stream format. No real provider is called.
 */
type Frame = Record<string, unknown>;
interface Seen {
  path: string;
  headers: IncomingMessage['headers'];
  body: any;
}

let server: Server;
let seen: Seen[] = [];
let answers: Frame[][] = [];

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let raw = '';
    for await (const chunk of request) raw += chunk;
    seen.push({ path: request.url ?? '', headers: request.headers, body: JSON.parse(raw) });
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const frame of answers.shift() ?? []) {
      response.write(`event: ${frame.type ?? frame.event_type}\ndata: ${JSON.stringify(frame)}\n\n`);
    }
    response.end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv('ANTHROPIC_BASE_URL', url);
  vi.stubEnv('OPENAI_BASE_URL', `${url}/v1`);
  vi.stubEnv('XAI_BASE_URL', `${url}/xai/v1`);
  vi.stubEnv('GOOGLE_GEMINI_BASE_URL', url);
});
afterAll(() => {
  vi.unstubAllEnvs();
  server.close();
});
beforeEach(() => {
  seen = [];
  answers = [];
});

const CHECK = { character: 'lira', skill: 'athletics', dc: 15, reason: 'Kapı' };
const JSON_ARGS = JSON.stringify(CHECK);

const claude = (stop: string, index: number, start: Frame, delta: Frame): Frame[] => [
  { type: 'message_start', message: { id: `msg_${stop}`, type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, cache_read_input_tokens: 100, cache_creation_input_tokens: 40, cache_creation: { ephemeral_1h_input_tokens: 30, ephemeral_5m_input_tokens: 10 }, output_tokens: 1 } } },
  { type: 'content_block_start', index, content_block: start },
  { type: 'content_block_delta', index, delta },
  { type: 'content_block_stop', index },
  { type: 'message_delta', delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 20 } },
  { type: 'message_stop' },
];

const responsesUsage = { input_tokens: 150, input_tokens_details: { cached_tokens: 100, cache_write_tokens: 40 }, output_tokens: 20, output_tokens_details: { reasoning_tokens: 5 }, total_tokens: 170 };
const responses = (output: Frame[], text?: string): Frame[] => [
  { type: 'response.created', response: { id: 'r', status: 'in_progress', output: [] } },
  ...output.flatMap((item, output_index): Frame[] => [
    { type: 'response.output_item.added', output_index, item },
    ...(item.type === 'message' ? [{ type: 'response.output_text.delta', output_index, content_index: 0, item_id: 'm', delta: item.phase === 'commentary' ? 'Zar atayım.' : text }] : []),
  ]),
  { type: 'response.completed', response: { id: 'r', status: 'completed', output, usage: responsesUsage } },
];
const message = (text: string, phase: string): Frame => ({ type: 'message', id: 'm', role: 'assistant', status: 'completed', phase, content: [{ type: 'output_text', text, annotations: [] }] });

const geminiUsage = { total_input_tokens: 150, total_cached_tokens: 100, total_output_tokens: 15, total_thought_tokens: 5 };
const gemini = (id: string, status: string, step: Frame, delta: Frame): Frame[] => [
  { event_type: 'interaction.created', interaction: { id, status: 'in_progress' } },
  { event_type: 'step.start', index: 0, step },
  { event_type: 'step.delta', index: 0, delta },
  { event_type: 'step.stop', index: 0 },
  { event_type: 'interaction.completed', interaction: { id, status, usage: geminiUsage } },
];

const STORY = 'Kapı açıldı.\n>>>\nİçeri gir\nDinle';
const reasoning = { type: 'reasoning', id: 'rs', summary: [], encrypted_content: 'sealed' };
const functionCall = (args = JSON_ARGS, name = 'ability_check'): Frame => ({ type: 'function_call', id: 'fc', call_id: 'c1', name, arguments: args, status: 'completed' });

function table() {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: fixedRng([12]), store: new GameStore(save), seedParty: true });
  log.append({ type: 'player_action', actor: 'Ada', text: 'Kapıyı omuzluyorum' });
  return { game, log };
}

async function play(provider: GmProvider, model: string) {
  const { game, log } = table();
  let streamed = '';
  const result = await runGmTurn(game, (text) => (streamed += text), { provider, model, effort: 'max', apiKey: 'test-key' });
  return { game, log, result, streamed };
}

/** What every provider must do with the same story. */
function expectTurn({ game, log, result, streamed }: Awaited<ReturnType<typeof play>>) {
  expect(log.recent(10).find((event) => event.type === 'ability_check')).toMatchObject({ total: 17, success: true });
  expect(result).toMatchObject({ narration: 'Kapı açıldı.', suggestions: ['İçeri gir', 'Dinle'], modelCalls: 2, inputTokens: 300, cacheReadTokens: 200, outputTokens: 40, costKnown: true });
  expect(result.costUsd).toBeGreaterThan(0);
  expect(streamed).toBe('Kapı açıldı.');
  expect(seen).toHaveLength(2);
  expect(result.sessionTools).toEqual(gmToolNames(game).map((name) => name.replace('mcp__game__', '')));
  expect(seen[0]!.body.tools.map((tool: { name: string }) => tool.name)).toEqual(result.sessionTools);
}

describe('GM backends', () => {
  it('plays a turn with Claude through the Messages API', async () => {
    answers = [
      claude('tool_use', 0, { type: 'tool_use', id: 'c1', name: 'ability_check', input: {} }, { type: 'input_json_delta', partial_json: JSON_ARGS }),
      claude('end_turn', 0, { type: 'text', text: '' }, { type: 'text_delta', text: STORY }),
    ];
    const turn = await play('claude-api', 'claude-sonnet-5-6');
    expectTurn(turn);
    // Two calls of 10 fresh, 100 read, 10 + 30 written and 20 out at Sonnet 5.6 prices.
    expect(turn.result.costUsd).toBeCloseTo((2 * (10 * 2 + 100 * 0.1 + 10 * 2.5 + 30 * 4 + 20 * 10)) / 1e6, 10);
    expect(seen[0]!.headers.authorization).toBe('Bearer test-key');
    expect(seen[0]!.body).toMatchObject({ output_config: { effort: 'max' }, system: [{ cache_control: { ttl: '1h' } }] });
    expect(seen[1]!.body.messages[2].content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'c1', is_error: false, content: expect.stringContaining('SUCCESS') });
  });

  it('caches what the GM told before for an hour and sends the rest of the turn after it', async () => {
    const { game, log } = table();
    log.append({ type: 'narration', text: 'Kapı gıcırdıyor.' });
    log.append({ type: 'player_action', actor: 'Ada', text: 'Tekrar deniyorum' });
    answers = [claude('end_turn', 0, { type: 'text', text: '' }, { type: 'text_delta', text: STORY })];
    await runGmTurn(game, undefined, { provider: 'claude-api', model: 'claude-sonnet-5-6', effort: 'medium', apiKey: 'k' });
    const [told, now] = seen[0]!.body.messages[0].content;
    expect(told).toEqual({ type: 'text', text: expect.stringMatching(/Kapı gıcırdıyor\.\n$/), cache_control: { type: 'ephemeral', ttl: '1h' } });
    expect(now).toEqual({ type: 'text', text: expect.stringMatching(/^\[player Ada\] Tekrar deniyorum/) });
  });

  it.each([
    { provider: 'openai', model: 'gpt-6.2-sol', path: '/v1/responses', effort: 'max', role: 'developer' },
    { provider: 'grok', model: 'grok-4.7', path: '/xai/v1/responses', effort: 'xhigh', role: 'system' },
  ] as const)('plays a turn with $provider through the Responses API', async ({ provider, model, path, effort, role }) => {
    answers = [
      responses([reasoning, message('Zar atayım.', 'commentary'), functionCall()]),
      responses([message(STORY, 'final_answer')], STORY),
    ];
    expectTurn(await play(provider, model));
    expect(seen[0]!.path).toBe(path);
    expect(seen[0]!.headers.authorization).toBe('Bearer test-key');
    expect(seen[0]!.body).toMatchObject({ store: false, reasoning: { effort }, input: [{ role }, { role: 'user' }] });
    // The second call carries the whole conversation: the sealed reasoning, the call and its result.
    expect(seen[1]!.body.input.slice(2)).toMatchObject([
      { type: 'reasoning', encrypted_content: 'sealed' },
      { type: 'message' },
      { type: 'function_call', call_id: 'c1' },
      { type: 'function_call_output', call_id: 'c1', output: expect.stringContaining('SUCCESS') },
    ]);
  });

  it('plays a turn with Gemini through the Interactions API', async () => {
    answers = [
      gemini('i1', 'requires_action', { type: 'function_call', id: 'c1', name: 'ability_check', arguments: {} }, { type: 'arguments_delta', arguments: JSON_ARGS }),
      gemini('i2', 'completed', { type: 'model_output' }, { type: 'text', text: STORY }),
    ];
    expectTurn(await play('gemini', 'gemini-3.8-flash'));
    expect(seen[0]!.headers['x-goog-api-key']).toBe('test-key');
    expect(seen[0]!.body).toMatchObject({ generation_config: { thinking_level: 'high' }, system_instruction: expect.stringContaining('Game Master') });
    expect(seen[1]!.body).toMatchObject({
      previous_interaction_id: 'i1',
      system_instruction: expect.stringContaining('Game Master'),
      input: [{ type: 'function_result', call_id: 'c1', name: 'ability_check', is_error: false }],
    });
  });

  it('hands bad arguments and foreign tools back to the model instead of the game', async () => {
    answers = [
      responses([functionCall('{"character":"lira"'), functionCall('{"character":"lira","dc":99}'), functionCall('{}', 'send_mail')]),
      responses([message(STORY, 'final_answer')], STORY),
    ];
    const { log } = await play('openai', 'gpt-6.2-sol');
    expect(log.recent(10).map((event) => event.type)).toEqual(['player_action']);
    const outputs = seen[1]!.body.input.filter((item: Frame) => item.type === 'function_call_output').map((item: Frame) => item.output);
    expect(outputs).toEqual([expect.stringMatching(/^ERROR: Invalid/), expect.stringMatching(/^ERROR: Invalid/), expect.stringMatching(/send_mail is not a game tool/)]);
  });

  it('fails the turn when the answer is cut off, without running its tools', async () => {
    answers = [claude('max_tokens', 0, { type: 'tool_use', id: 'c1', name: 'ability_check', input: {} }, { type: 'input_json_delta', partial_json: JSON_ARGS })];
    const { game, log } = table();
    await expect(runGmTurn(game, undefined, { provider: 'claude-api', model: 'claude-sonnet-5-6', effort: 'medium', apiKey: 'k' })).rejects.toThrow(/max_tokens/);
    expect(log.recent(10).map((event) => event.type)).toEqual(['player_action']);
  });
});
