import type { Browser, Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chromium, openTable, type Table } from './table.ts';

/** What the players and the Game Master of the QA game wished for, on the screen; see `vitest.browser.config.ts` for how to run these. */

let browser: Browser;
const tables: Table[] = [];
beforeAll(async () => {
  browser = await chromium();
});
afterAll(() => browser?.close());
afterEach(async ({ task }) => {
  const folder = process.env.QA_SHOTS;
  if (folder) for (const [index, page] of browser.contexts().flatMap((context) => context.pages()).entries()) await page.screenshot({ path: `${folder}/${task.name.replace(/[^a-z]+/gi, '-').slice(0, 50)}-${index}.png` });
  for (const context of browser.contexts()) await context.close();
  for (const table of tables.splice(0)) await table.close();
});
const seat = async (heroes: Parameters<typeof openTable>[1]): Promise<Table> => {
  const table = await openTable(browser, heroes);
  tables.push(table);
  return table;
};
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first();
const shot = async (page: Page, name: string): Promise<void> => {
  if (process.env.QA_SHOTS) await page.screenshot({ path: `${process.env.QA_SHOTS}/${name}.png` });
};
/** Nothing on the page hangs over its right edge. */
const fits = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

describe('the Game Master', () => {
  it('picks the map of a fight from pictures, and has the notes beside the map', async () => {
    const table = await seat({ lira: 'Lira' });
    const gm = await table.look(table.gm, { viewport: { width: 1920, height: 1000 } });
    await button(gm, 'Savaş başlat').click();
    await gm.locator('.gm-map').nth(14).waitFor();
    await gm.locator('.gm-map', { hasText: 'Sokak' }).click();
    await gm.locator('.gm-map', { hasText: 'Sokak' }).scrollIntoViewIfNeeded();
    await shot(gm, 'gm-maps');
    const player = await table.look(table.players[0]!.user);
    await table.fight([player]);
    await table.myTurn(player);
    await gm.locator('.gm-desk').waitFor();
    // Both can be read at once, and the line between them can be pulled.
    const [map, desk] = await Promise.all([gm.locator('.map').boundingBox(), gm.locator('.gm-desk').boundingBox()]);
    expect(map!.x + map!.width <= desk!.x + 1 || desk!.x + desk!.width <= map!.x + 1).toBe(true);
    const grip = (await gm.locator('.gm-desk .resizer').boundingBox())!;
    await gm.mouse.move(grip.x + grip.width / 2, grip.y + 200);
    await gm.mouse.down();
    await gm.mouse.move(grip.x - 80, grip.y + 200, { steps: 4 });
    await gm.mouse.up();
    expect((await gm.locator('.gm-desk').boundingBox())!.width).toBeGreaterThan(desk!.width + 40);
  });

  it('changes what a seller has while the players look at it', async () => {
    const table = await seat({ lira: 'Lira' });
    await table.act('show_wares', { seller: 'Mirza', kind: 'smith' });
    const gm = await table.look(table.gm);
    await button(gm, /Malları düzenle/).click();
    await gm.getByLabel('Eklenecek eşya').fill('Rope');
    await gm.getByLabel('Adet').fill('2');
    await gm.getByLabel('Fiyat (GP)').fill('7');
    await gm.locator('.shop-new').getByRole('button', { name: 'Ekle' }).click();
    await gm.locator('.shop .notice', { hasText: 'Rope, 7 GP, 2 tane' }).waitFor();
    const player = await table.look(table.players[0]!.user);
    await button(player, /Mallara bak/).click();
    await player.locator('.shop .item-row', { hasText: 'Rope' }).first().waitFor();
    await gm.locator('.shop-stocked').first().getByRole('button', { name: /satılmasın/ }).click();
    await gm.waitForTimeout(300);
  });
});

describe('a player', () => {
  it('gives gold to a friend, or splits it evenly', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const page = await table.look(table.players[0]!.user);
    await page.getByRole('tab', { name: 'Eşyalar' }).click();
    await table.act('give_items', { character: table.players[0]!.characterId, items: [], gp: 100 });
    await page.locator('.loot-shared').getByRole('button', { name: /herkese 50 GP/ }).waitFor();
    await shot(page, 'loot-share');
    await button(page, 'Altın ver').click();
    await page.getByLabel('Kaç GP?').fill('30');
    await shot(page, 'give-gold');
    await button(page, 'Eşit paylaş: herkese 15 GP').click();
    await page.locator('.entry', { hasText: /eşit paylaştı/ }).or(page.getByText(/eşit paylaştı/)).first().waitFor({ state: 'attached' });
  });

  it('sees at 0 Hit Points what comes next', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await table.fight(pages);
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, hp: 0 });
    await pages[0]!.locator('.downed').waitFor();
    expect(await pages[0]!.locator('.downed-box').count()).toBe(6);
    expect(await pages[1]!.locator('.downed').count()).toBe(0);
  });

  it('sees the table cheer a new level', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const [lira, doran] = table.players;
    const page = await table.look(doran!.user);
    await page.locator('#side-panel').waitFor();
    await table.act('grant', { character: lira!.characterId, next_level: true });
    const own = await lira!.user.sit(`${table.base.replace('http', 'ws')}/ws`, table.partyId);
    own.send({ type: 'level_up', characterId: lira!.characterId, choices: {} });
    await page.locator('.risen-card', { hasText: 'Lira 2. seviyeye ulaştı!' }).waitFor();
    await shot(page, 'level-up');
    own.socket.close();
  });

  it('fights in a market street without a road barrier', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#side-panel').waitFor();
    await table.fight([page], 'rat', 'street');
    await table.myTurn(page);
    await page.waitForTimeout(500);
    await shot(page, 'street');
  });

  it('reads how friends are invited', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.getByTitle('Davet linki').click();
    await page.locator('dialog.invite').getByText(/Tavernbox penceresine geç/).waitFor();
    await shot(page, 'invite');
    await page.locator('dialog.invite').getByRole('button', { name: 'Kapat' }).click();
  });
});

describe('a tablet held upright', () => {
  it('keeps the sheet beside the story, and nothing hangs over the edge', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, { viewport: { width: 768, height: 1024 }, hasTouch: true });
    await page.locator('#side-panel').waitFor();
    const [side, story] = await Promise.all([page.locator('#side-panel').boundingBox(), page.locator('.story').boundingBox()]);
    expect(side!.width).toBeGreaterThan(200);
    expect(story!.width).toBeGreaterThan(300);
    expect(await fits(page)).toBe(true);
    const phone = await table.look(table.players[0]!.user, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await phone.locator('.topbar').waitFor();
    expect(await fits(phone)).toBe(true);
  });
});
