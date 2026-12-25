import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it } from 'vitest';
import { listPrice } from '../../server/src/gm/backends/pricing.ts';
import { GM_PROVIDERS, gmSettings } from '../../server/src/gm/settings.ts';
import { GAME_MASTERS, GameMaster } from './gm.mjs';
import { listLocalModels, localAddress } from './local-ai.mjs';

/** The panel's Game Master over an .env that is only an object. */
function gameMaster(values: Record<string, string> = {}, isPackage = false) {
  const env = {
    values: () => values,
    change: (changes: Record<string, string | null>) => {
      for (const [name, value] of Object.entries(changes)) value === null ? delete values[name] : (values[name] = value);
    },
  };
  return { gm: new GameMaster({ isPackage: () => isPackage }, env), values };
}

let server: Server | undefined;
afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));
async function serve(answers: Record<string, unknown>, key?: string) {
  server = createServer((request, response) => {
    const found = key && request.headers.authorization !== `Bearer ${key}` ? 401 : request.url! in answers ? 200 : 404;
    response.writeHead(found, { connection: 'close' }).end(JSON.stringify(answers[request.url!] ?? {}));
  });
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
}

it('offers what the server accepts', () => {
  expect(Object.keys(GAME_MASTERS).sort()).toEqual(Object.keys(GM_PROVIDERS).sort());
  for (const [id, { keyName, models }] of Object.entries(GAME_MASTERS)) {
    const provider = GM_PROVIDERS[id as keyof typeof GM_PROVIDERS];
    expect(keyName).toBe(provider.keyName);
    if (id !== 'local') expect(models[0]!.id).toBe(provider.defaultModel);
    for (const model of models) {
      const { gm, values } = gameMaster();
      gm.choose({ id, model: model.id, key: 'a-key-1234' });
      expect(gmSettings(values)).toMatchObject({ provider: id, model: model.id });
      expect(listPrice(model.id, { inputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 1 })).not.toBeNull();
    }
  }
});

it('tells that a key is stored, never the key', () => {
  const { gm, values } = gameMaster({ OPENAI_API_KEY: 'sk-very-secret', LOCAL_AI_KEY: 'lm-very-secret' });
  gm.choose({ id: 'openai', model: 'gpt-6-luna' });
  expect(values).toMatchObject({ GM_PROVIDER: 'openai', GM_MODEL: 'gpt-6-luna', OPENAI_API_KEY: 'sk-very-secret' });
  const state = gm.state();
  expect(JSON.stringify(state)).not.toContain('secret');
  expect(state.options.filter(({ hasKey }) => hasKey).map(({ id }) => id)).toEqual(['openai', 'local']);
  expect(() => gm.choose({ id: 'grok' })).toThrow('{name} için anahtar gerekli');
});

it('offers no Claude sign-in in the package for players', () => {
  for (const values of [{}, { GM_PROVIDER: 'claude' }]) {
    const { gm } = gameMaster(values, true);
    expect(gm.state()).toMatchObject({ id: 'claude-api', ready: false });
    expect(gm.state().options.map(({ id }) => id)).not.toContain('claude');
    expect(() => gm.choose({ id: 'claude' })).toThrow('Bu Game Master tanınmıyor');
  }
  expect(gameMaster().gm.state().id).toBe('claude');
  expect(gameMaster({ GM_PROVIDER: 'local' }, true).gm.state().id).toBe('local');
});

it('changes between online and local without leaving a model behind', () => {
  const { gm, values } = gameMaster({ GM_PROVIDER: 'claude-api', GM_MODEL: 'claude-opus-5-6', ANTHROPIC_API_KEY: 'sk-1234567890' });
  gm.choose({ id: 'local', model: '', url: 'localhost:1234' });
  expect(gm.state()).toMatchObject({ id: 'local', model: null, ready: true, localUrl: 'http://localhost:1234/v1' });
  expect(gmSettings(values)).toMatchObject({ provider: 'local', model: 'auto', baseUrl: 'http://localhost:1234/v1' });
  gm.choose({ id: 'local', model: 'google/gemma-4-26b-a4b', url: 'http://localhost:1234/v1' });
  expect(gmSettings(values).model).toBe('google/gemma-4-26b-a4b');
  gm.choose({ id: 'claude-api', model: 'claude-sonnet-5-6' });
  expect(values).not.toHaveProperty('GM_MODEL');
  expect(gm.state().model).toBe('claude-sonnet-5-6');
});

it('reads an address however it was written', () => {
  expect(['127.0.0.1:1234', 'http://127.0.0.1:1234/', ' http://127.0.0.1:1234/v1/ '].map((text) => localAddress(text))).toEqual(Array(3).fill('http://127.0.0.1:1234/v1'));
  expect(() => localAddress(' ')).toThrow('Sunucu adresi gerekli');
  for (const wrong of ['ftp://x', 'http://', 'a b']) expect(() => localAddress(wrong)).toThrow('Sunucu adresi okunamadı');
});

it('lists the models of LM Studio and says which cannot play', async () => {
  const loaded = (context_length: number) => [{ id: 'x', config: { context_length } }];
  const address = await serve(
    {
      '/api/v1/models': {
        models: [
          { type: 'llm', key: 'good', loaded_instances: loaded(32_768), capabilities: { trained_for_tool_use: true } },
          { type: 'llm', key: 'short', loaded_instances: loaded(4096) },
          { type: 'llm', key: 'plain', loaded_instances: [], max_context_length: 131_072, capabilities: { trained_for_tool_use: false } },
          { type: 'embedding', key: 'embed', loaded_instances: [] },
        ],
      },
    },
    'the-key',
  );
  await expect(listLocalModels(address, undefined)).rejects.toThrow('Yerel sunucu bir anahtar istiyor');
  expect(await listLocalModels(address, 'the-key')).toEqual([
    { id: 'good', loaded: true, problem: null },
    { id: 'short', loaded: true, problem: 'context' },
    { id: 'plain', loaded: false, problem: 'tools' },
  ]);
});

it('lists the models of other servers by name', async () => {
  expect(await listLocalModels(await serve({ '/v1/models': { data: [{ id: 'llama' }] } }), undefined)).toEqual([{ id: 'llama', loaded: false, problem: null }]);
  await expect(listLocalModels('http://127.0.0.1:9/v1', undefined)).rejects.toThrow('Yerel yapay zekâya ulaşılamadı');
});
