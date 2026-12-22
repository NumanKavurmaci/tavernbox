import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { becomesReachable } from './reach.mjs';

it('waits for a new address without asking this computer for its name', async () => {
  const server = createServer((_request, answer) => void answer.end('ok'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  // .invalid never resolves, so only the address from `find` can lead to the server.
  const url = `http://yeni-masa.invalid:${(server.address() as AddressInfo).port}`;
  let asked = 0;
  const find = async () => (++asked < 3 ? undefined : '127.0.0.1');
  expect(await becomesReachable(url, { find, everyMs: 1 })).toBe(true);
  expect(asked).toBe(3);
  expect(await becomesReachable(url, { find: async () => undefined, everyMs: 1, giveUpMs: 20 })).toBe(false);
  await new Promise((resolve) => server.close(resolve));
  expect(await becomesReachable(url, { find: async () => '127.0.0.1', everyMs: 1, giveUpMs: 20 })).toBe(false);
});
