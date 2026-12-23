import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Funnel } from './funnel.mjs';
import { Host } from './host.mjs';

const FAKE = fileURLToPath(new URL('./testing/cloudflared.mjs', import.meta.url));
const ADDRESS = 'https://masa.pango-lin.ts.net';
const OPEN = [{ say: 'Available on the internet:' }, { say: `${ADDRESS}/` }, { say: '|-- proxy http://127.0.0.1:8787' }];
const CONSENT = 'https://login.tailscale.com/f/funnel?node=n123';

let folder: string;
let children: { args: string[]; child: ChildProcess }[];
beforeEach(() => {
  for (const name of ['SITE_URL', 'SITE_OWN', 'WEB_ORIGINS', 'INVITE_WAY']) vi.stubEnv(name, undefined);
  folder = mkdtempSync(join(tmpdir(), 'tavernbox-funnel-'));
  children = [];
});
afterEach(async () => {
  for (const { child } of children) child.kill();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await vi.waitFor(() => rmSync(folder, { recursive: true, force: true }), { timeout: 5000 });
});

const options = (script: object[], more: object = {}) => ({
  program: () => 'tailscale',
  status: async () => ({ BackendState: 'Running' }),
  launch: (args: string[]) => {
    const child = spawn(process.execPath, [FAKE, JSON.stringify(script)], { stdio: ['ignore', 'pipe', 'pipe'] });
    children.push({ args, child });
    return child;
  },
  names: async () => async () => '127.0.0.1',
  wrongAt: async () => undefined,
  everyMs: 2,
  watchMs: 20,
  ...more,
});
const make = (script: object[], more?: object, lost = () => {}) => new Funnel({ path: (...parts: string[]) => join(folder, ...parts) }, lost, options(script, more));

it('opens the lasting address, which closes with this program', async () => {
  const lost = vi.fn();
  const funnel = make(OPEN, {}, lost);
  expect(await funnel.start(8787)).toBe(ADDRESS);
  // Without --bg: a funnel in the background would stay open after the game.
  expect(children[0]!.args).toEqual(['funnel', 'http://127.0.0.1:8787']);
  children[0]!.child.kill();
  await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce());
});

it('shows the page where the host allows Funnel, once, and waits for it', async () => {
  const onConsent = vi.fn();
  const script = [{ say: 'Funnel is not enabled on your tailnet.\nTo enable, visit:\n' }, { say: CONSENT }, { wait: 100 }, { say: 'Success.' }, ...OPEN];
  expect(await make(script, { onConsent }).start(8787)).toBe(ADDRESS);
  expect(onConsent.mock.calls).toEqual([[CONSENT]]);
});

it('says what is missing', async () => {
  const download = vi.fn();
  await expect(make(OPEN, { program: () => undefined, download }).start(8787)).rejects.toMatchObject({ title: 'Önce Tailscale’i kur' });
  expect(download).toHaveBeenCalledOnce();
  for (const status of [async () => ({ BackendState: 'NeedsLogin' }), async () => Promise.reject(new Error('no service'))]) {
    await expect(make(OPEN, { status }).start(8787)).rejects.toMatchObject({ title: 'Tailscale’e giriş yap' });
  }
  expect(children).toEqual([]);
  await expect(make([{ say: 'error: listener already exists for port 443' }, { end: 1 }]).start(8787)).rejects.toMatchObject({
    title: 'Tailscale linki açılamadı',
    detail: expect.stringContaining('port 443'),
  });
});

it('changes the way of an open invitation, and remembers it', async () => {
  const quick = options([{ address: 'ejder-kule-masa.trycloudflare.com' }, { connected: true }]);
  const host = new Host(`${folder}/`, { tunnel: quick, funnel: options(OPEN) });
  Object.assign(host.server, { child: {}, tell: () => {}, stop: async () => void (host.server.child = undefined) });
  vi.spyOn(host.project, 'isInstalled').mockReturnValue(true);
  vi.spyOn(host.quick, 'hasProgram').mockReturnValue(true);
  vi.spyOn(host.saves, 'backup').mockResolvedValue(true);
  vi.spyOn(host.saves, 'info').mockImplementation(async () => ({ users: ['Ada'], parties: [{ name: 'Masa', slug: 'masa', signupCode: '1234' }] }));
  const link = () => host.state().invite.tables[0]!.link;

  await host.act('invite');
  await vi.waitFor(() => expect(link()).toBe('https://ejder-kule-masa.trycloudflare.com/games/masa'));
  await host.act('tailscale');
  await vi.waitFor(() => expect(link()).toBe(`${ADDRESS}/games/masa`));
  expect(host.state().invite).toMatchObject({ fixed: true, tailscale: true });
  expect(host.quick.url).toBeUndefined();
  // Another start of the panel still knows.
  expect(new Host(`${folder}/`).tunnel).toBeInstanceOf(Funnel);

  await host.act('cloudflare');
  await vi.waitFor(() => expect(link()).toMatch(/trycloudflare/));
  expect(host.lasting.url).toBeUndefined();
  await host.close();
});
