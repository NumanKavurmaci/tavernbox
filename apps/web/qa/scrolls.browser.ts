import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, stage, type Table } from './table.ts';

/** Spell Scrolls and magic ammunition as their player meets them on the screen; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const WIDE = { viewport: { width: 1600, height: 1000 } };

const give = async (table: Table, character: string, items: Array<{ index: string; base?: string; count?: number }>, gp = 0): Promise<void> => {
  const given = await table.act('give_items', { character, items: items.map((item) => ({ count: 1, ...item })), gp });
  if (!given.ok) throw new Error(given.text);
};
const bag = async (page: Page): Promise<string> => {
  await page.getByRole('tab', { name: 'Eşyalar' }).click();
  return page.locator('#side-panel').innerText();
};
const purse = async (page: Page): Promise<number> => {
  const gp = /Çanta\s+(\d+) GP/.exec(await bag(page))?.[1];
  if (gp === undefined) throw new Error('The bag shows no purse');
  return Number(gp);
};

describe('a Spell Scroll in a Wizard’s bag', () => {
  it('says what it takes to copy, and the copying spends the scroll, the gold and the hours', async () => {
    const table = await seat({ tavi: 'Tavi' });
    const tavi = table.players[0]!.characterId;
    await give(table, tavi, [{ index: 'spell-scroll', base: 'feather-fall' }, { index: 'spell-scroll', base: 'burning-hands' }, { index: 'spell-scroll', base: 'scorching-ray' }, { index: 'spell-scroll', base: 'cure-wounds' }], 100);
    const page = await table.look(table.players[0]!.user, WIDE);
    await page.locator('#side-panel').waitFor();
    const before = await purse(page);
    const panel = page.locator('#side-panel');
    const open = (spell: string) => panel.getByText(`Spell Scroll (${spell})`).first().click();
    // What its own spellbook has is not copied again; what is above its spell slots waits, and is read with a check.
    await open('Burning Hands');
    await panel.getByText('Bu büyü zaten büyü kitabında.').waitFor();
    await open('Scorching Ray');
    await panel.getByText('Bu seviyeden Büyü Hanen olunca kitabına kopyalayabilirsin.').waitFor();
    await panel.getByText(/önce Zorluk 12 bir büyü yeteneği zarı atılır/).waitFor();
    // A spell of another class's list is not read at all.
    await open('Cure Wounds');
    await panel.getByText('Bu büyü sınıfının büyü listesinde yok: okuyamazsın.').waitFor();
    expect(await button(page, 'Kitaba kopyala').count()).toBe(0);
    await open('Feather Fall');
    await panel.getByText(/Büyü kitabına kopyalama: 2 saat, 50 GP ve Zorluk 11/).waitFor();
    await shot(page, 'scroll-card');
    await button(page, 'Kitaba kopyala').click();
    await page.getByText('Feather Fall büyüsünü büyü kitabına kopyalama').first().waitFor();
    await page.locator('.roll-button').click();
    const told = page.getByText(/Tavi(, Feather Fall büyüsünü Spell Scroll’dan büyü kitabına kopyaladı| büyüyü kitabına geçiremedi) \(2 saat, 50 GP\)/).first();
    await told.waitFor();
    await shot(page, 'scroll-copied');
    // Pass or fail: the scroll is dust, the gold is spent and two hours have gone by.
    await expect.poll(() => purse(page)).toBe(before - 50);
    expect(await bag(page)).not.toContain('Spell Scroll (Feather Fall)');
    await page.getByText(/10:00/).first().waitFor();
    if ((await told.innerText()).includes('kopyaladı')) {
      const view = await table.act('give_items', { character: tavi, items: [{ index: 'spell-scroll', base: 'feather-fall', count: 1 }], gp: 0 });
      expect(view.ok).toBe(true);
      await open('Feather Fall');
      await panel.getByText('Bu büyü zaten büyü kitabında.').waitFor();
    }
  });
});

describe('a Spell Scroll on a counter', () => {
  it('is bought with its spell, lies in the bag under that name, and is sold again for half its price', async () => {
    const table = await seat({ tavi: 'Tavi' });
    const tavi = table.players[0]!.characterId;
    await give(table, tavi, [], 200);
    const shown = await table.act('show_wares', { seller: 'Mirza', kind: 'magic' });
    expect(shown.text).toMatch(/Spell Scroll \([^)]+\) \d+ GP \(Common\)/);
    const page = await table.look(table.players[0]!.user, WIDE);
    await page.locator('#side-panel').waitFor();
    const before = await purse(page);
    await button(page, /Mallara bak/).click();
    const shop = page.locator('dialog.shop');
    const row = shop.locator('.item-row', { hasText: /Spell Scroll \(/ }).first();
    await row.waitFor();
    const name = /Spell Scroll \([^)]+\)/.exec(await row.innerText())![0];
    const price = Number(/Satın al (\d+) GP/.exec(await row.innerText())![1]);
    expect([30, 50]).toContain(price);
    await shot(page, 'scroll-shop');
    await row.getByRole('button', { name: /Satın al/ }).click();
    await shop.getByRole('button', { name: `${price} GP öde` }).click();
    await expect.poll(async () => (await shop.innerText()).includes(name)).toBe(false);
    await shop.getByRole('button', { name: 'Eşyalarını sat' }).click();
    // The counter steps aside, and the bag has a price beside what the seller takes.
    const panel = page.locator('#side-panel');
    await panel.getByText(name).first().click();
    await shot(page, 'scroll-sell');
    const sell = panel.locator('button', { hasText: new RegExp(`^Sat\\s*${price / 2}\\s*GP$`) });
    await sell.click();
    await shot(page, 'scroll-selling');
    await panel.getByRole('button', { name: `${price / 2} GP’ye sat` }).click();
    await expect.poll(() => purse(page)).toBe(before - price / 2);
    expect(await bag(page)).not.toContain(name);
  });
});

describe('in a fight', () => {
  it('a scroll that is read and a magic arrow that is shot are gone from the bag when it is over', async () => {
    const table = await seat({ tavi: 'Tavi', lira: 'Lira' });
    const [tavi, lira] = table.players.map(({ characterId }) => characterId) as [string, string];
    await give(table, tavi, [{ index: 'spell-scroll', base: 'ray-of-sickness' }, { index: 'spell-scroll', base: 'fire-bolt', count: 2 }]);
    await give(table, lira, [{ index: 'ammunition-1', base: 'arrows', count: 2 }, { index: 'broom-of-flying' }]);
    const pages = [await table.look(table.players[0]!.user, WIDE), await table.look(table.players[1]!.user, WIDE)] as [Page, Page];
    for (const page of pages) await page.locator('#side-panel').waitFor();
    await table.fight(pages, 'rat');
    await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300 });
    const foe = (page: Page) => page.locator('.map-token[role="button"][data-id="rat-1"]');
    const tile = (page: Page, name: string) => page.locator(`.move-bar .tile[aria-label^="${name}"]`);
    const turn = async (page: Page, play: () => Promise<void>): Promise<void> => {
      for (let tries = 0; tries < 200; tries += 1) {
        if (await page.getByText(/^Sıra sende/).first().isVisible().catch(() => false)) break;
        for (const other of pages) await other.getByRole('button', { name: 'Şimdi kullanma' }).click({ timeout: 80 }).catch(() => {});
        await page.waitForTimeout(150);
      }
      await page.waitForTimeout(500);
      await play();
      for (let rolls = 0; rolls < 8; rolls += 1) {
        await page.locator('.roll-button').click({ timeout: 400 }).catch(() => {});
        await page.waitForTimeout(200);
      }
      await button(page, 'Turu bitir').click();
    };
    const [wizard, fighter] = pages;
    const shoots = async (): Promise<void> =>
      turn(fighter, async () => {
        // A broom that is only carried is there to ride: it asks for no Attunement.
        await fighter.locator('.move-tabs').getByRole('tab', { name: /Eşya/ }).click();
        await tile(fighter, 'Broom of Flying').waitFor();
        await fighter.locator('.move-tabs').getByRole('tab', { name: /Saldırı/ }).click();
        await tile(fighter, 'Shortbow (Arrows +1)').click();
        await foe(fighter).click();
      });
    const reads = async (): Promise<void> =>
      turn(wizard, async () => {
        await wizard.locator('.move-tabs').getByRole('tab', { name: /Büyü/ }).click();
        // Under the scroll's own heading, apart from the Wizard's own spells.
        await wizard.getByText('Spell Scroll (Ray of Sickness)').first().waitFor();
        await shot(wizard, 'scroll-bar');
        await tile(wizard, 'Ray of Sickness').click();
        await foe(wizard).click();
        await button(wizard, 'Büyüyü onayla').click();
      });
    // Whoever is first: each plays once.
    const first = await Promise.race(pages.map((page, index) => page.getByText(/^Sıra sende/).first().waitFor({ state: 'attached', timeout: 30_000 }).then(() => index)));
    for (const index of first === 0 ? [0, 1] : [1, 0]) await (index === 0 ? reads() : shoots());
    await wizard.locator('.fight-lines', { hasText: /Spell Scroll \(Ray of Sickness\) ile Ray of Sickness/ }).first().waitFor();
    await wizard.locator('.fight-lines', { hasText: /Shortbow ile saldırıyor/ }).first().waitFor();
    expect((await table.act('end_combat', { outcome: 'no_winner' })).ok).toBe(true);
    for (const page of pages) await button(page, 'Hikâyeye dön').click();
    await expect.poll(async () => (await bag(wizard)).includes('Spell Scroll (Ray of Sickness)'), { timeout: 15_000 }).toBe(false);
    expect(await bag(wizard)).toContain('2 × Spell Scroll (Fire Bolt)');
    await expect.poll(async () => /(?<!\d × )Arrows \+1/.test(await bag(fighter)) && !(await bag(fighter)).includes('2 × Arrows +1'), { timeout: 15_000 }).toBe(true);
  }, 180_000);
});
