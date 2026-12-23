import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Tunnel, assetName } from './tunnel.mjs';

const FAKE = fileURLToPath(new URL('./testing/cloudflared.mjs', import.meta.url));
const NAME = 'composer-continuity-ons-zus.trycloudflare.com';
const GOOD = [{ address: NAME }, { connected: true }];
type Step = { say?: string; wait?: number; address?: string; connected?: boolean; end?: number };

let folder: string;
let tunnel: Tunnel | undefined;
let started: { args: string[]; child: ChildProcess }[];
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'tavernbox-tunnel-'));
  started = [];
});
afterEach(async () => {
  tunnel?.stop();
  vi.unstubAllGlobals();
  await Promise.all(started.map(({ child }) => ended(child)));
  rmSync(folder, { recursive: true, force: true });
});

const project = { path: (...parts: string[]) => join(folder, ...parts) };
const ended = (child: ChildProcess) => (child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise((resolve) => child.once('exit', resolve)));
const log = () => readFileSync(join(folder, 'data/gunluk/tunel.log'), 'utf8');

/** A tunnel whose cloudflared follows one script per start; the last one repeats. */
function make(scripts: Step[][], options: object = {}, onLost: () => void = () => {}) {
  const launch = (args: string[]) => {
    const script = scripts[Math.min(started.length, scripts.length - 1)];
    const child = spawn(process.execPath, [FAKE, JSON.stringify(script)], { stdio: ['ignore', 'pipe', 'pipe'] });
    started.push({ args, child });
    return child;
  };
  tunnel = new Tunnel(project, onLost, { launch, names: async () => async () => '127.0.0.1', wrongAt: async () => undefined, everyMs: 2, watchMs: 20, ...options });
  return tunnel;
}

it('knows the program of each system', () => {
  expect([assetName('win32', 'x64'), assetName('win32', 'arm64'), assetName('linux', 'arm64'), assetName('sunos', 'x64')]).toEqual([
    'cloudflared-windows-amd64.exe',
    'cloudflared-windows-amd64.exe',
    'cloudflared-linux-arm64',
    undefined,
  ]);
});

it('opens a tunnel to the game server alone, untouched by other settings of the host', async () => {
  expect(await make([GOOD]).start(8787)).toBe(`https://${NAME}`);
  expect(tunnel!.url).toBe(`https://${NAME}`);
  const settings = join(folder, 'data/araclar/tunel.yml');
  expect(started.map(({ args }) => args)).toEqual([['tunnel', '--config', settings, '--no-autoupdate', '--url', 'http://127.0.0.1:8787']]);
  expect(readFileSync(settings, 'utf8')).toBe('{}\n');
  expect(log()).toContain('Registered tunnel connection');
});

it('takes no other address in the output for the link', async () => {
  const noise = [{ say: 'Requesting new quick Tunnel on trycloudflare.com...' }, { say: 'see https://developers.cloudflare.com/cloudflare-one/ and https://api.trycloudflare.com/tunnel' }];
  expect(await make([[...noise, ...GOOD]]).start(8787)).toBe(`https://${NAME}`);
});

it('is not open before Cloudflare has connected it', async () => {
  let open = false;
  const opening = make([[{ address: NAME }, { wait: 300 }, { connected: true }]]).start(8787).then(() => (open = true));
  await vi.waitFor(() => expect(log()).toContain(NAME));
  expect([open, tunnel!.url]).toEqual([false, undefined]);
  await opening;
});

it('goes over HTTPS where the network lets no QUIC out', async () => {
  const second = 'other-words-than-before.trycloudflare.com';
  const blocked = [{ address: NAME }, { say: 'Failed to dial a quic connection error="timeout: no recent network activity"' }];
  expect(await make([blocked, [{ address: second }, { connected: true }]], { connectMs: 300 }).start(8787)).toBe(`https://${second}`);
  expect(started.map(({ args }) => args.includes('http2'))).toEqual([false, true]);
  await ended(started[0]!.child);
  expect(tunnel!.url).toBe(`https://${second}`);
});

it('says so when nothing gets through to Cloudflare', async () => {
  await expect(make([[{ address: NAME }]], { connectMs: 200 }).start(8787)).rejects.toMatchObject({ title: 'Davet bağlantısı açılamadı', help: expect.stringContaining('VPN') });
  expect(started).toHaveLength(2);
  await Promise.all(started.map(({ child }) => ended(child)));
  expect(tunnel!.url).toBeUndefined();
});

it('does not ask again when Cloudflare gives no address', async () => {
  const refused = [{ say: 'failed to request quick Tunnel: status_code="429 Too Many Requests"' }, { end: 1 }];
  await expect(make([refused]).start(8787)).rejects.toMatchObject({ help: expect.stringContaining('çok fazla link'), detail: expect.stringContaining('429') });
  expect(started).toHaveLength(1);
  await expect(make([[]], { addressMs: 100 }).start(8787)).rejects.toMatchObject({ help: expect.stringContaining('İnternet'), detail: expect.stringContaining('no address') });
});

it('reports a program that cannot start', async () => {
  const launch = () => spawn(join(folder, 'yok.exe'), [], { stdio: ['ignore', 'pipe', 'pipe'] });
  await expect(make([], { launch }).start(8787)).rejects.toMatchObject({ title: 'Davet bağlantısı açılamadı', detail: expect.stringContaining('ENOENT') });
});

it('hears that the tunnel broke, but not when the host closed it', async () => {
  const lost = vi.fn();
  await make([GOOD], {}, lost).start(8787);
  started[0]!.child.kill();
  await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce());
  expect(tunnel!.url).toBeUndefined();

  await tunnel!.start(8787);
  tunnel!.stop();
  await ended(started[1]!.child);
  expect(lost).toHaveBeenCalledOnce();
});

it('ends a tunnel that Cloudflare has forgotten, instead of leaving a dead link', async () => {
  const lost = vi.fn();
  await make([[...GOOD, { wait: 50 }, { say: 'Register tunnel error from server side error="Unauthorized: Tunnel not found"' }]], {}, lost).start(8787);
  await vi.waitFor(() => expect(lost).toHaveBeenCalledOnce());
});

it('closes the earlier tunnel when a new one is opened', async () => {
  await make([GOOD]).start(8787);
  await tunnel!.start(8787);
  await ended(started[0]!.child);
  expect(started[1]!.child.exitCode).toBeNull();
});

it('tells that the link works only once it does', async () => {
  let exists = false;
  const seen: boolean[] = [];
  const slow = vi.fn();
  await make([GOOD], { names: async () => async () => (exists ? '127.0.0.1' : undefined), slowMs: 20 }).start(8787);
  void tunnel!.watch((works: boolean) => seen.push(works), slow);
  await vi.waitFor(() => expect(slow).toHaveBeenCalledOnce());
  expect(seen).toEqual([]);
  exists = true;
  await vi.waitFor(() => expect(seen).toEqual([true]));
  expect(log()).toMatch(/the name does not exist yet[^]*the link works/);
});

it('follows a link that stops working and comes back', async () => {
  let wrong: string | undefined;
  const asked = vi.fn(async () => '127.0.0.1');
  const seen: boolean[] = [];
  await make([GOOD], { names: async () => asked, wrongAt: async () => wrong }).start(8787);
  void tunnel!.watch((works: boolean) => seen.push(works), () => {});
  await vi.waitFor(() => expect(seen).toEqual([true]));
  wrong = 'HTTP 530';
  await vi.waitFor(() => expect(seen).toEqual([true, false]));
  wrong = undefined;
  await vi.waitFor(() => expect(seen).toEqual([true, false, true]));
  expect(asked).toHaveBeenCalledOnce();
});

it('says nothing more about a link that was closed', async () => {
  const seen = vi.fn();
  await make([GOOD], { names: async () => async () => undefined }).start(8787);
  const watching = tunnel!.watch(seen, () => {});
  tunnel!.stop();
  await watching;
  expect(seen).not.toHaveBeenCalled();
});

it('keeps a downloaded program only when it is the file GitHub describes', async () => {
  const bytes = Buffer.from('cloudflared');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const github = (stated: string | undefined) =>
    vi.stubGlobal('fetch', async (url: string) =>
      url.startsWith('https://api.github.com/')
        ? { ok: true, json: async () => ({ assets: [{ name: assetName(), digest: stated, browser_download_url: 'https://github.com/file' }] }) }
        : { ok: true, arrayBuffer: async () => bytes },
    );
  make([GOOD]);
  for (const bad of [`sha256:${'0'.repeat(64)}`, undefined]) {
    github(bad);
    await expect(tunnel!.download()).rejects.toMatchObject({ title: 'Davet aracı indirilemedi' });
    expect(tunnel!.hasProgram()).toBe(false);
  }
  github(`sha256:${digest}`);
  await tunnel!.download();
  expect(tunnel!.hasProgram()).toBe(true);
  expect(readdirSync(join(folder, 'data/araclar'))).toHaveLength(1);
  expect(existsSync(join(folder, 'data/gunluk'))).toBe(false);
});
