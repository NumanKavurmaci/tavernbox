import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Host } from './host.mjs';

const FAKE = fileURLToPath(new URL('./testing/cloudflared.mjs', import.meta.url));
const URL_ = 'https://ejder-kule-masa.trycloudflare.com';
const LINK = `${URL_}/games/numans-game`;

let folder: string;
let host: Host;
let exists: boolean;
let wrong: string | undefined;
let tell: ReturnType<typeof vi.fn>;
let users: string[];

/** The panel with an open table, a cloudflared that is played by a script, and a name that exists when the test says so. */
beforeEach(() => {
  for (const name of ['SITE_URL', 'SITE_OWN', 'WEB_ORIGINS']) vi.stubEnv(name, undefined);
  folder = mkdtempSync(join(tmpdir(), 'tavernbox-invite-'));
  exists = false;
  wrong = undefined;
  users = ['Ada'];
  const script = JSON.stringify([{ address: new URL(URL_).hostname }, { connected: true }]);
  host = new Host(`${folder}/`, {
    tunnel: {
      launch: () => spawn(process.execPath, [FAKE, script], { stdio: ['ignore', 'pipe', 'pipe'] }),
      names: async () => async () => (exists ? '127.0.0.1' : undefined),
      wrongAt: async () => wrong,
      everyMs: 2,
      watchMs: 20,
      giveUpMs: 20,
      slowMs: 30,
    },
  });
  tell = vi.fn();
  Object.assign(host.server, { child: {}, tell, stop: async () => void (host.server.child = undefined) });
  vi.spyOn(host.project, 'isInstalled').mockReturnValue(true);
  vi.spyOn(host.tunnel, 'hasProgram').mockReturnValue(true);
  vi.spyOn(host.saves, 'info').mockImplementation(async () => ({ users, parties: [{ name: "Numan's Game", slug: 'numans-game', signupCode: '1234' }] }));
  vi.spyOn(host.saves, 'backup').mockResolvedValue(true);
});
afterEach(async () => {
  await host.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  // Windows lets go of the folder only when the program has ended.
  await vi.waitFor(() => rmSync(folder, { recursive: true, force: true }), { timeout: 5000 });
});

const invite = () => host.state().invite;
const link = () => invite().tables[0]!.link;

it('shows no link, neither here nor in the game, before it works', async () => {
  await host.act('invite');
  expect(invite()).toMatchObject({ open: true, reachable: null, slow: false });
  expect(link()).toBeNull();
  await vi.waitFor(() => expect(invite().slow).toBe(true));
  expect(link()).toBeNull();
  expect(tell).not.toHaveBeenCalled();

  exists = true;
  await vi.waitFor(() => expect(invite().reachable).toBe(true));
  expect(link()).toBe(LINK);
  expect(tell.mock.calls).toEqual([[URL_]]);
});

it('shows a link that exists but does not answer with a warning, and does not hand it to the game', async () => {
  exists = true;
  wrong = 'HTTP 502';
  await host.act('invite');
  await vi.waitFor(() => expect(invite().reachable).toBe(false));
  expect(link()).toBe(LINK);
  expect(tell).not.toHaveBeenCalled();
  wrong = undefined;
  await vi.waitFor(() => expect(tell).toHaveBeenCalledWith(URL_));
});

it('takes the link back when the invitation or the table is closed', async () => {
  exists = true;
  for (const way of ['uninvite', 'close']) {
    host.server.child = {} as never;
    await host.act('invite');
    await vi.waitFor(() => expect(link()).toBe(LINK));
    await host.act(way);
    expect(invite()).toMatchObject({ open: false, reachable: null });
    expect(link()).toBeNull();
  }
});

it('says that the link broke when the tunnel ends by itself', async () => {
  exists = true;
  await host.act('invite');
  await vi.waitFor(() => expect(invite().reachable).toBe(true));
  host.tunnel.child!.kill();
  await vi.waitFor(() => expect(host.state().problem).toMatchObject({ title: 'Davet bağlantısı koptu' }));
  expect(invite()).toMatchObject({ open: false, reachable: null });
  expect(tell).toHaveBeenLastCalledWith(null);
});

it('tells a restarted game its address again', async () => {
  exists = true;
  await host.act('invite');
  await vi.waitFor(() => expect(tell).toHaveBeenCalledOnce());
  host.server.start = async () => void (host.server.child = {} as never);
  vi.spyOn(host, 'prepare').mockResolvedValue(undefined);
  await host.whileClosed(() => {});
  expect(tell.mock.calls).toEqual([[URL_], [URL_]]);
});

it('tells the shared site where the table is only once that works', async () => {
  vi.stubEnv('SITE_URL', 'https://game.app');
  const publish = vi.spyOn(host.site, 'publish').mockResolvedValue(undefined);
  await host.act('invite');
  await host.look(true);
  expect(publish).not.toHaveBeenCalled();
  exists = true;
  await vi.waitFor(() => expect(publish).toHaveBeenCalledWith('numans-game', URL_));
  expect(link()).toBe('https://game.app/games/numans-game?signup-code=1234');
});

it('wants an account first', async () => {
  users = [];
  await expect(host.act('invite')).rejects.toMatchObject({ title: 'Önce kendi hesabını aç' });
  expect(invite().open).toBe(false);
});
