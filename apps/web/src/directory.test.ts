import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PUT } from '../api/where/[slug].ts';
import { parseRoute, readInviteLink } from './route.ts';

const KEY = 'a'.repeat(43);
const HOME = 'https://bir-iki-uc.trycloudflare.com';

describe('the table directory', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
      const [name, key, value, ...options] = JSON.parse(init.body) as string[];
      if (name === 'GET') return Response.json({ result: store.get(key!) ?? null });
      if (options.includes('NX') && store.has(key!)) return Response.json({ result: null });
      store.set(key!, value!);
      return Response.json({ result: 'OK' });
    });
  });
  const url = (slug: string) => `https://game.app/api/where/${slug}`;
  const find = (slug: string) => GET(new Request(url(slug)));
  const put = (slug: string, body: object) => PUT(new Request(url(slug), { method: 'PUT', body: JSON.stringify(body) }));

  it('leads to the server that holds the name, wherever it moves', async () => {
    expect((await find('numans-game')).status).toBe(404);
    expect((await put('numans-game', { server: HOME, key: KEY })).status).toBe(200);
    expect(await (await find('Numans-Game')).json()).toEqual({ server: HOME });
    await put('numans-game', { server: 'https://baska-yer.trycloudflare.com', key: KEY });
    expect(await (await find('numans-game')).json()).toEqual({ server: 'https://baska-yer.trycloudflare.com' });
  });

  it('gives a name to one host only, and points nowhere but at tunnels', async () => {
    await put('numans-game', { server: HOME, key: KEY });
    expect((await put('numans-game', { server: 'https://hirsiz.trycloudflare.com', key: 'b'.repeat(43) })).status).toBe(409);
    for (const server of ['https://evil.example', 'https://evil.example/.trycloudflare.com', 'http://bir.trycloudflare.com', `${HOME}/x`]) {
      expect((await put('yeni', { server, key: KEY })).status).toBe(400);
    }
    expect((await put('yeni', { server: HOME, key: 'kısa' })).status).toBe(400);
  });
});

describe('table addresses', () => {
  it('reads the table and the code of an invitation', () => {
    expect(parseRoute(new URL('https://game.app/games/numans-game?signup-code=1234'))).toEqual({ slug: 'numans-game', signupCode: '1234' });
    expect(parseRoute(new URL('https://game.app/?signup-code=1234'))).toEqual({ slug: null, signupCode: '' });
    expect(readInviteLink(' https://game.app/games/numans-game?signup-code=1234 ')?.route.slug).toBe('numans-game');
    expect(readInviteLink('javascript:alert(1)//games/x')).toBeNull();
    expect(readInviteLink('ABCD2345')).toBeNull();
  });
});
