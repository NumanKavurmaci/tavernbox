import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seededRng } from '../../../packages/rules-engine/src/index.ts';
import { DEFAULT_TABLE_SETTINGS, type ServerMessage } from '@dnd/shared';
import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { buildApp } from '../../server/src/app.ts';
import { SAMPLE_BUILDS } from '../../server/src/sample-party.ts';
import { joinParty, newPlayer, type Client, type TestPlayer } from '../../server/src/test-client.ts';

/** A game with a player as its Game Master on a server of its own, and browsers that look at it. */

const DIST = fileURLToPath(new URL('../dist', import.meta.url));

/** Playwright from this repository, or else the one installed for the whole machine. */
export async function chromium(): Promise<Browser> {
  const here = createRequire(import.meta.url);
  let where: string;
  try {
    where = here.resolve('playwright');
  } catch {
    where = join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright', 'index.js');
  }
  const playwright = here(where) as typeof import('playwright');
  return playwright.chromium.launch();
}

type Built = keyof typeof SAMPLE_BUILDS;

/** `heroes`: who plays, by the sample build and the name it goes by; the first is Ada's, the second Bora's. */
export async function openTable(browser: Browser, heroes: Partial<Record<Built, string>> = { lira: 'Lira' }) {
  if (!existsSync(DIST)) throw new Error('Run `pnpm build` first: these tests look at the built game');
  const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, openTables: true, webDistPath: DIST, rng: seededRng(7) });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const gm = await newPlayer(app, 'Mert');
  const settings = { ...DEFAULT_TABLE_SETTINGS, gm: 'player' as const, enemies: 'server' as const };
  const { partyId } = await gm.call<{ partyId: string }>('POST', '/api/parties', { name: 'Deneme masası', settings });
  const { parties } = await gm.call<{ parties: Array<{ slug: string }> }>('GET', '/api/me');
  const slug = parties[0]!.slug;

  const players: Array<{ user: TestPlayer; characterId: string; build: Built }> = [];
  for (const [index, [build, name]] of (Object.entries(heroes) as Array<[Built, string]>).entries()) {
    const user = ['Ada', 'Bora'][index]!;
    const player = await newPlayer(app, user);
    await joinParty(gm, player, partyId);
    const seat = await player.sit(`${base.replace('http', 'ws')}/ws`, partyId);
    seat.send({ type: 'create_character', build: { ...SAMPLE_BUILDS[build], name } });
    let mine: [string, string] | undefined;
    while (!mine) mine = Object.entries((await seat.until('party')).owners).find(([, owner]) => owner === user);
    players.push({ user: player, characterId: mine[0], build });
    seat.socket.close();
    await seat.closed;
  }

  const desk = await gm.sit(`${base.replace('http', 'ws')}/ws`, partyId);
  let asked = 0;
  /** One of the GM's actions; whoever has to roll for it does so in the browser, or not at all. */
  const act = async (name: string, args: Record<string, unknown>): Promise<Extract<ServerMessage, { type: 'gm_result' }>> => {
    asked += 1;
    desk.send({ type: 'gm_action', id: asked, name, args, force: true });
    for (;;) {
      const result = await desk.until('gm_result');
      if (result.id === asked) return result;
    }
  };

  /** A browser with this user signed in, at the table. */
  const look = async (who: TestPlayer | null, options: BrowserContextOptions = {}, path = `/games/${slug}`): Promise<Page> => {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'tr-TR', reducedMotion: 'reduce', ...options });
    const session = who && { serverId: base, token: who.token, username: who.user.username };
    await context.addInitScript((stored) => {
      if (stored) localStorage.setItem('dnd.session', JSON.stringify(stored));
    }, session);
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    await page.goto(base + path);
    return page;
  };
  /** Starts a fight and rolls Initiative on every page given. Its monsters are weak, and the server plays them. */
  const fight = async (pages: Page[], monster = 'rat', map?: string): Promise<void> => {
    let started = false;
    const starting = act('start_combat', { monsters: [{ monster }], ...(map ? { map } : {}) }).then((result) => {
      if (!result.ok) throw new Error(result.text);
      started = true;
    });
    for (let tries = 0; !started && tries < 60; tries += 1) {
      for (const page of pages) await page.locator('.roll-button').click({ timeout: 250 }).catch(() => {});
      await pages[0]!.waitForTimeout(100);
    }
    await starting;
  };
  /** The first player's turn, with the controls for it on the screen. */
  const myTurn = async (page: Page): Promise<void> => {
    await page.getByText(/^Sıra sende/).first().waitFor({ state: 'attached', timeout: 30_000 });
    await page.waitForTimeout(500);
  };
  return { app, base, slug, partyId, gm, players, desk: desk as Client, act, look, fight, myTurn, close: () => app.close() };
}
export type Table = Awaited<ReturnType<typeof openTable>>;
