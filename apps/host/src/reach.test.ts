import { createServer, type RequestListener, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { becomesReachable, lastingNames, newNames, overHttps, whatIsWrong } from './reach.mjs';

const open: Server[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const server of open.splice(0)) await new Promise((resolve) => (server.closeAllConnections(), server.close(resolve)));
});

const healthy: RequestListener = (_request, answer) => void answer.end('{"ok":true,"language":"tr"}');

/** A server at an address whose name never resolves (.invalid), so only an address given by hand leads to it. */
async function outside(listener: RequestListener = healthy) {
  const server = createServer(listener);
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://yeni-masa.invalid:${(server.address() as AddressInfo).port}`;
}

const failure = (code: string) => Object.assign(new Error(code), { code });
const noName = async () => Promise.reject(failure('ENOTFOUND'));

it('waits for a new address without asking this computer for its name', async () => {
  const url = await outside();
  let asked = 0;
  const find = async () => (++asked < 3 ? undefined : '127.0.0.1');
  expect(await becomesReachable(url, { find, everyMs: 1 })).toBe(true);
  expect(asked).toBe(3);
});

it('keeps waiting for a name that Cloudflare makes late, and says once that it is slow', async () => {
  const url = await outside();
  const slow = vi.fn();
  const notes: string[] = [];
  const from = Date.now();
  // Far longer than an address that exists may stay silent.
  const find = async () => (Date.now() - from < 150 ? undefined : '127.0.0.1');
  expect(await becomesReachable(url, { find, slow, note: (text: string) => notes.push(text), everyMs: 2, giveUpMs: 10, slowMs: 30 })).toBe(true);
  expect(slow).toHaveBeenCalledOnce();
  expect(notes).toEqual(['the name does not exist yet']);
});

it('does not call a quick name slow', async () => {
  const slow = vi.fn();
  expect(await becomesReachable(await outside(), { find: async () => '127.0.0.1', slow, everyMs: 1 })).toBe(true);
  expect(slow).not.toHaveBeenCalled();
});

it('gives up on an address that exists and does not answer', async () => {
  const url = await outside((_request, answer) => void answer.writeHead(530).end('error code: 1033'));
  const notes: string[] = [];
  expect(await becomesReachable(url, { find: async () => '127.0.0.1', note: (text: string) => notes.push(text), everyMs: 1, giveUpMs: 20 })).toBe(false);
  expect(notes).toEqual(['HTTP 530 error code: 1033']);
});

it('stops waiting when the invitation is closed', async () => {
  let wanted = true;
  setTimeout(() => (wanted = false), 20);
  expect(await becomesReachable('https://yeni-masa.invalid', { find: async () => undefined, wanted: () => wanted, everyMs: 1 })).toBe(false);
});

it('tells what is wrong with an address', async () => {
  expect(await whatIsWrong(await outside(), '127.0.0.1')).toBeUndefined();
  // The tunnel works, the game server behind it does not.
  expect(await whatIsWrong(await outside((_request, answer) => void answer.writeHead(502).end()), '127.0.0.1')).toBe('HTTP 502');
  // A provider's page in place of a blocked one.
  expect(await whatIsWrong(await outside((_request, answer) => void answer.end('<h1>Erişim engellendi</h1>')), '127.0.0.1')).toBe('another page answered');
  expect(await whatIsWrong(await outside(() => {}), '127.0.0.1', 30)).toBeTruthy();
  const gone = await outside();
  await new Promise((resolve) => open.pop()!.close(resolve));
  expect(await whatIsWrong(gone, '127.0.0.1')).toBe('ECONNREFUSED');
});

it('asks no other DNS service while Cloudflare itself says the name does not exist', async () => {
  const other = vi.fn(async () => '192.0.2.1');
  const find = await newNames('trycloudflare.com', { own: async () => noName, others: [other], blindMs: 0, againMs: 0 });
  for (let times = 0; times < 5; times += 1) expect(await find('yeni-masa.trycloudflare.com')).toBeUndefined();
  // An early question there would hide the name from friends for half an hour.
  expect(other).not.toHaveBeenCalled();
});

it('leaves the other DNS services unasked while Tailscale’s own servers do not have the name', async () => {
  const fetched = vi.fn();
  vi.stubGlobal('fetch', fetched);
  let asked = 0;
  const own = async () => async () => (++asked < 4 ? noName() : '192.0.2.9');
  const find = await lastingNames('ts.net', { own, blindMs: 0, againMs: 0 });
  const found = [];
  for (let times = 0; times < 4; times += 1) found.push(await find('masa.ornek.ts.net'));
  expect(found).toEqual([undefined, undefined, undefined, '192.0.2.9']);
  expect(fetched).not.toHaveBeenCalled();
});

it('forgives a name server that answers most of the time', async () => {
  let asked = 0;
  const other = vi.fn(async () => '192.0.2.1');
  const own = async () => async () => (++asked % 3 === 1 ? noName() : Promise.reject(failure('ETIMEOUT')));
  const find = await newNames('trycloudflare.com', { own, others: [other], blindMs: 0, againMs: 0 });
  for (let times = 0; times < 12; times += 1) expect(await find('a.trycloudflare.com')).toBeUndefined();
  expect(other).not.toHaveBeenCalled();
});

it('takes the address from the domain’s own servers as soon as it is there', async () => {
  let asked = 0;
  const own = async () => async () => (++asked < 2 ? noName() : '104.16.230.132');
  const find = await newNames('trycloudflare.com', { own, others: [] });
  expect([await find('a.trycloudflare.com'), await find('a.trycloudflare.com')]).toEqual([undefined, '104.16.230.132']);
});

it('asks others, late and seldom, where the domain’s own servers are out of reach', async () => {
  for (const own of [async () => Promise.reject(failure('ETIMEOUT')), async () => async () => Promise.reject(failure('ETIMEOUT'))]) {
    const silent = vi.fn(noName);
    const other = vi.fn(async () => '192.0.2.1');
    const find = await newNames('trycloudflare.com', { own, others: [silent, other], blindMs: 40, againMs: 10_000 });
    expect(await find('a.trycloudflare.com')).toBeUndefined();
    expect(silent).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await find('a.trycloudflare.com')).toBe('192.0.2.1');
    expect(await find('a.trycloudflare.com')).toBeUndefined();
    expect(other).toHaveBeenCalledOnce();
  }
});

it('reads the answers of DNS over HTTPS', async () => {
  const answers: Record<string, unknown> = {
    // An alias comes before the address it leads to.
    one: { Status: 0, Answer: [{ type: 5, data: 'x.example.' }, { type: 1, data: '192.0.2.7' }] },
    none: { Status: 3 },
  };
  vi.stubGlobal('fetch', async (url: string) => {
    const kind = new URL(url).hostname;
    if (!(kind in answers)) throw new Error('no network');
    return { json: async () => answers[kind] };
  });
  expect(await overHttps('a.example', ['https://down', 'https://none', 'https://one'])).toBe('192.0.2.7');
  expect(await overHttps('a.example', ['https://down', 'https://none'])).toBeUndefined();
});
