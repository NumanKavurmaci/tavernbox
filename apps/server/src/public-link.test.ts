import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { client, newParty, newPlayer } from './test-client.ts';

const HOST = 'ejder-kule-masa.trycloudflare.com';
let folder: string;
let app: FastifyInstance;
let edge: Server;
let base: string;

/** Passes requests on as Cloudflare and cloudflared do: the public name stays in Host, and the friend's address is added. */
function cloudflare(port: number) {
  const headersOf = (headers: object) => ({ ...headers, host: HOST, 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https' });
  const server = createServer((incoming, answer) => {
    const call = request({ host: '127.0.0.1', port, method: incoming.method, path: incoming.url, headers: headersOf(incoming.headers), agent: false }, (reply) => {
      answer.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(answer);
    });
    incoming.pipe(call);
  });
  server.on('upgrade', (incoming, socket) => {
    const call = request({ host: '127.0.0.1', port, path: incoming.url, headers: headersOf(incoming.headers), agent: false });
    const head = (status: string, headers: string[]) => {
      const pairs = headers.flatMap((name, at) => (at % 2 === 0 ? [`${name}: ${headers[at + 1]}`] : []));
      return `HTTP/1.1 ${status}\r\n${pairs.join('\r\n')}\r\n\r\n`;
    };
    call.on('upgrade', (reply, inner) => {
      socket.write(head('101 Switching Protocols', reply.rawHeaders));
      socket.on('error', () => inner.destroy()).pipe(inner);
      inner.on('error', () => socket.destroy()).pipe(socket);
    });
    call.on('response', (reply) => socket.end(head(`${reply.statusCode} Refused`, ['content-length', '0'])));
    call.end();
  });
  return server;
}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'tavernbox-link-'));
  writeFileSync(join(folder, 'index.html'), '<title>Tavernbox</title>');
  app = await buildApp({ database: ':memory:', webOrigins: ['http://localhost:5173'], logger: false, openTables: true, webDistPath: folder, publicUrl: () => `https://${HOST}` });
  await app.listen({ host: '127.0.0.1', port: 0 });
  edge = cloudflare((app.server.address() as AddressInfo).port);
  await new Promise<void>((resolve) => edge.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(edge.address() as AddressInfo).port}`;
});
afterEach(async () => {
  edge.closeAllConnections();
  await new Promise((resolve) => edge.close(resolve));
  await app.close();
  rmSync(folder, { recursive: true, force: true });
});

it('leads a friend from the link to a seat at the table', async () => {
  const ada = await newPlayer(app, 'Ada');
  const partyId = await newParty(ada, "Numan's Game");
  const { publicUrl, parties } = await ada.call<{ publicUrl: string; parties: { slug: string }[] }>('GET', '/api/me');
  expect(publicUrl).toBe(`https://${HOST}`);
  const path = `/games/${parties[0]!.slug}`;

  // The panel looks at this one to know that the link works.
  expect(await (await fetch(`${base}/health`)).json()).toMatchObject({ ok: true });
  const page = await fetch(`${base}${path}`);
  expect([page.status, await page.text()]).toEqual([200, '<title>Tavernbox</title>']);
  expect(await (await fetch(`${base}/api${path}`)).json()).toMatchObject({ name: "Numan's Game", open: true });

  const post = (body: object) => fetch(`${base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json', origin: `https://${HOST}` }, body: JSON.stringify(body) });
  const answer = await post({ username: 'Bora', password: 'uzun bir şifre', game: parties[0]!.slug });
  expect(answer.status).toBe(200);
  const { token } = (await answer.json()) as { token: string };
  const home = (await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${token}` } })).json()) as { parties: object[] };
  expect(home.parties).toMatchObject([{ id: partyId, isFounder: false }]);
});

it('connects the game itself through the link, but no other website', async () => {
  const ws = `${base.replace('http', 'ws')}/ws`;
  const friend = client(ws, { origin: `https://${HOST}` });
  await friend.opened;
  friend.socket.close();
  await expect(client(ws, { origin: 'https://evil.example' }).opened).rejects.toThrow(/403/);
});
