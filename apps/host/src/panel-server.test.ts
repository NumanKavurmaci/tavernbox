import { request, type Server } from 'node:http';
import { afterEach, expect, it, vi } from 'vitest';
import { createPanelServer } from './panel-server.mjs';
import { Problem } from './problem.mjs';

let server: Server | undefined;
const onLeft = vi.fn();
afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

const PORT = 18786;
async function start() {
  const act = vi.fn(async (name: string) => {
    if (name === 'broken') throw new Problem('Olmadı', 'Yeniden dene.');
    return { done: name };
  });
  const host = { project: { root: '/oyun/' }, look: async () => {}, state: () => ({ open: false }), act };
  server = createPanelServer(host, { port: PORT, onSeen: () => {}, onLeft, onQuit: () => {} }) as Server;
  await new Promise<void>((resolve) => server!.listen(PORT, '127.0.0.1', resolve));
  return act;
}

const ask = (method: string, path: string, headers: Record<string, string> = {}, body = '') =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    // agent: false: a kept-alive connection would belong to the previous test's closed server.
    const call = request({ host: '127.0.0.1', port: PORT, method, path, headers, agent: false }, (answer) => {
      let text = '';
      answer.setEncoding('utf8').on('data', (chunk) => (text += chunk));
      answer.on('end', () => resolve({ status: answer.statusCode!, body: text }));
    });
    call.once('error', reject);
    call.end(body);
  });

it('obeys only its own page on this computer', async () => {
  const act = await start();
  const page = await ask('GET', '/');
  const token = /name="panel-token" content="([\w-]{43})"/.exec(page.body)![1]!;

  // Another website can send requests here, but it does not know the token.
  expect((await ask('POST', '/api/do/open')).status).toBe(403);
  expect((await ask('POST', '/api/do/open', { 'x-panel-token': 'x'.repeat(43) })).status).toBe(403);
  // A name of the attacker's that points at this computer does not get the page with the token either.
  expect((await ask('GET', '/', { host: `evil.example:${PORT}` })).status).toBe(403);
  expect(act).not.toHaveBeenCalled();

  expect(JSON.parse((await ask('POST', '/api/do/open', { 'x-panel-token': token }, '{}')).body)).toEqual({ done: 'open' });
  const broken = await ask('POST', '/api/do/broken', { 'x-panel-token': token }, '{}');
  expect([broken.status, JSON.parse(broken.body)]).toEqual([409, { title: 'Olmadı', help: 'Yeniden dene.', detail: '', values: {} }]);
});

it('hears that its window was closed', async () => {
  await start();
  const token = /name="panel-token" content="([\w-]{43})"/.exec((await ask('GET', '/')).body)![1]!;
  expect((await ask('POST', '/api/left')).status).toBe(403);
  expect(onLeft).not.toHaveBeenCalled();
  expect((await ask('POST', '/api/left', { 'x-panel-token': token })).status).toBe(200);
  expect(onLeft).toHaveBeenCalledOnce();
});

it('serves only the files of the page', async () => {
  await start();
  for (const path of ['/../src/main.mjs', '/%2e%2e/src/main.mjs', '/.env']) expect((await ask('GET', path)).status).toBe(404);
});
