import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seededRng } from '../../../packages/rules-engine/src/index.ts';
import { DEFAULT_TABLE_SETTINGS, type Language, type ServerMessage, type TableSettings } from '@dnd/shared';
import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { buildApp } from '../../server/src/app.ts';
import { SAMPLE_BUILDS } from '../../server/src/sample-party.ts';
import { hero } from '../../server/src/rules/helpers.ts';
import { joinParty, newPlayer, type Client, type TestPlayer } from '../../server/src/test-client.ts';

/** A game with a player as its Game Master on a server of its own, and browsers that look at it. */

type GmResult = Extract<ServerMessage, { type: 'gm_result' }>;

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

/** The sample party, a Barbarian, which it has none of, and its Cleric with Command prepared. */
const BUILDS = { ...SAMPLE_BUILDS, korg: hero('korg', 1).build, herald: { ...SAMPLE_BUILDS.maren, preparedSpells: ['command', 'bless', 'cure-wounds', 'healing-word'] } };
type Built = keyof typeof BUILDS;

/** `heroes`: who plays, by the sample build and the name it goes by; the first is Ada's, the second Bora's. `plays`: what this table has otherwise than the rest, whose Game Master is a player and whose enemies the game plays. `serves`: where the table is reached from outside, and its language. */
export async function openTable(browser: Browser, heroes: Partial<Record<Built, string>> = { lira: 'Lira' }, plays: Partial<TableSettings> = {}, serves: { publicUrl?: string; language?: Language } = {}) {
  if (!existsSync(DIST)) throw new Error('Run `pnpm build` first: these tests look at the built game');
  const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, openTables: true, webDistPath: DIST, rng: seededRng(7), language: serves.language ?? 'tr', ...(serves.publicUrl ? { publicUrl: () => serves.publicUrl } : {}) });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const gm = await newPlayer(app, 'Mert');
  const settings = { ...DEFAULT_TABLE_SETTINGS, gm: 'player' as const, enemies: 'server' as const, ...plays };
  const { partyId } = await gm.call<{ partyId: string }>('POST', '/api/parties', { name: 'Deneme masası', settings });
  const { parties } = await gm.call<{ parties: Array<{ slug: string }> }>('GET', '/api/me');
  const slug = parties[0]!.slug;

  const players: Array<{ user: TestPlayer; characterId: string; build: Built }> = [];
  for (const [index, [build, name]] of (Object.entries(heroes) as Array<[Built, string]>).entries()) {
    const user = ['Ada', 'Bora'][index]!;
    const player = await newPlayer(app, user);
    await joinParty(gm, player, partyId);
    const seat = await player.sit(`${base.replace('http', 'ws')}/ws`, partyId);
    seat.send({ type: 'create_character', build: { ...BUILDS[build], name } });
    let mine: [string, string] | undefined;
    while (!mine) mine = Object.entries((await seat.until('party')).owners).find(([, owner]) => owner === user);
    players.push({ user: player, characterId: mine[0], build });
    seat.socket.close();
    await seat.closed;
  }

  const desk = await gm.sit(`${base.replace('http', 'ws')}/ws`, partyId);
  let asked = 0;
  const answers = new Map<number, (result: GmResult) => void>();
  // The one reader of the desk: a second action can be asked for while the first still waits for its rolls.
  void (async () => {
    for (;;) {
      const result = await desk.until('gm_result');
      answers.get(result.id)?.(result);
    }
  })();
  /** One of the GM's actions; whoever has to roll for it does so in the browser, or not at all. */
  const act = (name: string, args: Record<string, unknown>): Promise<GmResult> => {
    asked += 1;
    const id = asked;
    const answered = new Promise<GmResult>((resolve) => answers.set(id, resolve));
    desk.send({ type: 'gm_action', id, name, args, force: true });
    return answered;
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

/** For a file of these tests: one browser for all of them, and after each its tables and pages are closed. `QA_SHOTS=<folder>` keeps what every page showed at the end. */
export function stage() {
  let browser: Browser;
  const tables: Table[] = [];
  const folder = process.env.QA_SHOTS;
  beforeAll(async () => {
    browser = await chromium();
  });
  afterAll(() => browser?.close());
  afterEach(async ({ task }) => {
    if (folder) for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) await page.screenshot({ path: `${folder}/${task.name.replace(/[^a-z]+/gi, '-').slice(0, 50)}-${index}.png` });
    for (const context of browser.contexts()) await context.close();
    for (const table of tables.splice(0)) await table.close();
  });
  const seat = async (...how: Parameters<typeof openTable> extends [unknown, ...infer Rest] ? Rest : never): Promise<Table> => {
    const table = await openTable(browser, ...how);
    tables.push(table);
    return table;
  };
  /** Keeps a picture of the page as it is now, for whoever looks through them. */
  const shot = async (page: Page, name: string): Promise<void> => {
    if (folder) await page.screenshot({ path: `${folder}/${name}.png` });
  };
  return { seat, shot };
}

/** Nothing on the page hangs over its right edge. */
export const fits = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
export const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
export const PHONE_ACROSS = { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true };
