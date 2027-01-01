import type { AddressInfo } from 'node:net';
import { seededRng } from '@dnd/rules-engine';
import { afterEach, expect, it } from 'vitest';
import { buildApp, type AppOptions } from './app.ts';
import type { GmTrouble } from './gm/trouble.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { newParty, newPlayer } from './test-client.ts';

/** What the host and the players are told when something goes wrong. */

let app: Awaited<ReturnType<typeof buildApp>> | undefined;
afterEach(async () => app?.close());

const open = async (options: Partial<AppOptions> = {}) => (app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, rng: seededRng(3), language: 'tr', ...options }));

it('tells the table in a sentence and the host in full why the Game Master is silent', async () => {
  const heard: Array<GmTrouble | null> = [];
  const answers = [new Error('429 rate_limit_error'), { narration: 'Kapı açılır.', suggestions: [], modelCalls: 1 }];
  const server = await open({
    onGm: (trouble) => heard.push(trouble),
    gmTurn: (async () => {
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    }) as unknown as AppOptions['gmTurn'],
  });
  await server.listen({ host: '127.0.0.1', port: 0 });
  const ada = await newPlayer(server, 'Ada');
  const seat = await ada.sit(`ws://127.0.0.1:${(server.server.address() as AddressInfo).port}/ws`, await newParty(ada));
  seat.send({ type: 'create_character', build: SAMPLE_BUILDS.lira });
  await seat.until('party');
  seat.send({ type: 'action', text: 'Kapıyı açıyorum.' });
  expect(await seat.until('error')).toMatchObject({ code: 'gm-failed', message: 'GM yanıt veremedi. Yapay zekânın kullanım sınırı dolmuş. Biraz bekleyip yeniden yazın.' });
  expect(heard).toEqual([{ kind: 'limit', detail: '429 rate_limit_error' }]);

  while ((await seat.until('gm_status')).busy);
  seat.send({ type: 'action', text: 'Yeniden deniyorum.' });
  while (!(await seat.until('gm_status')).busy);
  while ((await seat.until('gm_status')).busy);
  expect(heard.at(-1)).toBeNull();
  seat.socket.close();
});

it('writes down an error in the page of a signed-in player', async () => {
  const server = await open();
  const ada = await newPlayer(server, 'Ada');
  const crash = { message: 'TypeError: x', stack: 'at App', version: '1.0.15-alpha', page: '/', browser: 'Firefox' };
  await expect(ada.call('POST', '/api/crash', crash)).resolves.toEqual({ ok: true });
  await expect(ada.call('POST', '/api/crash', { ...crash, stack: 'x'.repeat(6001) })).rejects.toThrow('invalid');
  expect((await server.inject({ method: 'POST', url: '/api/crash', payload: crash })).statusCode).toBe(401);
});
