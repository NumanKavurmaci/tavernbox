import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, ENGINE, fits, PHONE, PHONE_ACROSS, stage } from './table.ts';

/** What the players decide themselves, and what the table tells them of one another; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const heroes = { lira: 'Lira', doran: 'Doran' };

describe('a Short Rest', () => {
  it('asks each player for Hit Dice at the same time, while the GM sees whom it waits for', async () => {
    const table = await seat(heroes);
    const [lira, doran] = table.players.map(({ characterId }) => characterId);
    const gm = await table.look(table.gm);
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user, PHONE)];
    for (const character of [lira, doran]) await table.act('deal_damage', { character, damage: '6', reason: 'Düşüş' });
    const resting = table.act('rest', { kind: 'short' });
    for (const page of pages) await page.getByRole('dialog', { name: 'Kısa Dinlenme' }).waitFor();
    await gm.getByText('Kısa Dinlenme: Lira, Doran seçimini yapıyor.').waitFor();
    await shot(pages[0]!, 'rest');
    await shot(pages[1]!, 'rest-phone');
    expect(await fits(pages[1]!)).toBe(true);

    const card = pages[0]!.getByRole('dialog', { name: 'Kısa Dinlenme' });
    // One die is there to spend at first level: no more, and none at all if the player wants.
    expect(await card.locator('output').innerText()).toBe('1');
    expect(await card.getByRole('button', { name: 'Bir artır' }).isDisabled()).toBe(true);
    await card.getByRole('button', { name: 'Bir azalt' }).click();
    expect(await card.locator('output').innerText()).toBe('0');
    await card.getByRole('button', { name: 'Dinlen' }).click();
    await gm.getByText('Kısa Dinlenme: Doran seçimini yapıyor.').waitFor();
    // Whoever has chosen waits as well, and is not asked again.
    await card.waitFor({ state: 'detached' });
    await gm.getByRole('button', { name: 'Beklemeden bitir' }).click();
    expect((await resting).ok).toBe(true);
    await pages[1]!.getByRole('dialog', { name: 'Kısa Dinlenme' }).waitFor({ state: 'detached' });
  });
});

describe('a Reaction that costs a spell slot', () => {
  it('is asked of its player before anything is spent', async () => {
    const table = await seat({ tavi: 'Tavi' }, { enemies: 'gm' });
    const [gm, player] = [await table.look(table.gm, { viewport: { width: 1920, height: 1000 } }), await table.look(table.players[0]!.user)];
    await player.locator('#side-panel').waitFor();
    await table.fight([player], 'wolf');
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, temp_hp: 300 });
    const asked = player.getByRole('dialog', { name: 'Shield' });
    for (let tries = 0; tries < 120 && !(await asked.isVisible()); tries += 1) {
      await button(gm, 'Bu turu oyun oynasın').click({ timeout: 100 }).catch(() => {});
      await player.locator('.roll-button').click({ timeout: 100 }).catch(() => {});
      await player.getByRole('button', { name: 'Turu bitir' }).first().click({ timeout: 100 }).catch(() => {});
      await player.waitForTimeout(80);
    }
    await asked.getByText('1. seviye bir Büyü Hanesi harcar').waitFor();
    await asked.getByText(/Wolf sana isabet ettirmek üzere/).waitFor();
    await shot(player, 'shield');
    await asked.getByRole('button', { name: 'Şimdi kullanma' }).click();
    await asked.waitFor({ state: 'detached' });
  });
});

describe('an attack on a touch screen', () => {
  it('marks its target with the first tap and strikes with the second', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, PHONE);
    await table.fight([page], 'ogre');
    await table.myTurn(page);
    const foe = page.locator('.map-token[role="button"][data-id="ogre-1"]');
    await page.locator('.move-bar .tile[aria-label^="Javelin"]').first().tap();
    await foe.dispatchEvent('click');
    await page.locator('.map-token.map-selected[data-id="ogre-1"]').waitFor();
    expect(await page.locator('.roll-button').count()).toBe(0);
    await shot(page, 'marked-phone');
    await foe.dispatchEvent('click');
    await page.locator('.roll-button').waitFor();
  });
});

describe('at the side of the fallen', () => {
  it('a player sees how the Death Saving Throws stand, until somebody heals them', async () => {
    const table = await seat(heroes);
    const [lira, doran] = [await table.look(table.players[0]!.user, PHONE), await table.look(table.players[1]!.user)];
    await table.fight([lira, doran]);
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, hp: 0 });
    const card = lira.locator('.downed');
    await card.getByText('Yere düştün.').waitFor();
    expect(await card.getByRole('img', { name: 'Başarı: 3 üzerinden 0' }).count()).toBe(1);
    expect(await fits(lira)).toBe(true);
    await shot(lira, 'downed-phone');
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, hp: 5 });
    await card.waitFor({ state: 'detached' });
  });
});

describe('a new level', () => {
  it('is cheered as it comes and not again for whoever arrives later', async () => {
    const table = await seat(heroes);
    const lira = table.players[0]!;
    const own = await table.look(lira.user);
    await own.locator('#side-panel').waitFor();
    await table.act('grant', { character: lira.characterId, next_level: true });
    await own.getByRole('button', { name: /seviye/i }).first().waitFor();
    await shot(own, 'may-level');
    const seatOf = await lira.user.sit(`${table.base.replace('http', 'ws')}/ws`, table.partyId);
    seatOf.send({ type: 'level_up', characterId: lira.characterId, choices: {} });
    await own.locator('.risen-card').waitFor();
    // It goes by itself.
    await own.locator('.risen-card').waitFor({ state: 'detached', timeout: 8000 });
    const late = await table.look(table.players[1]!.user);
    await late.locator('#side-panel').waitFor();
    await late.waitForTimeout(800);
    expect(await late.locator('.risen-card').count()).toBe(0);
    seatOf.socket.close();
  });
});

describe('gold among friends', () => {
  it('goes to one friend, is never more than the purse, and tells the friend', async () => {
    const table = await seat(heroes);
    const [lira, doran] = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await doran.locator('#side-panel').waitFor();
    await table.act('give_items', { character: table.players[0]!.characterId, items: [], gp: 40 });
    await lira.getByRole('tab', { name: 'Eşyalar' }).click();
    await button(lira, 'Altın ver').click();
    const [amount, friend] = [lira.getByLabel('Kaç GP?'), lira.locator('.give-gold').getByRole('button', { name: 'Doran' })];
    for (const wrong of ['', '0', '-5', '2.5', '99999']) {
      await amount.fill(wrong);
      expect(await friend.isDisabled(), wrong).toBe(true);
    }
    await amount.fill('25');
    await friend.click();
    await doran.locator('.loot-card', { hasText: '25 GP' }).waitFor();
    // What a friend gave is not offered to be split again.
    expect(await doran.locator('.loot-shared').count()).toBe(0);
    await shot(doran, 'gold-came');
  });
});

describe('the counter while the Game Master changes it', () => {
  it('shows the new price and what is gone to a player who stands at it, and keeps the GM’s tools from players', async () => {
    const table = await seat({ lira: 'Lira' });
    await table.act('show_wares', { seller: 'Mirza', kind: 'smith' });
    const player = await table.look(table.players[0]!.user);
    await button(player, /Mallara bak/).click();
    const shop = player.locator('dialog.shop');
    await shop.waitFor();
    expect(await shop.locator('.shop-new, .shop-stocked').count()).toBe(0);
    await table.act('stock_shop', { index: 'rope', price: 3, count: 1 });
    const rope = shop.locator('.item-row', { hasText: 'Rope' }).first();
    await rope.waitFor();
    expect(await rope.innerText()).toContain('3 GP');
    await table.act('stock_shop', { index: 'rope', price: 8 });
    await rope.filter({ hasText: '8 GP' }).waitFor();
    await table.act('stock_shop', { index: 'rope', remove: true });
    await rope.waitFor({ state: 'detached' });
  });
});

describe('an invitation', () => {
  it('has the link to copy once the table can be reached from outside', async () => {
    const table = await seat({ lira: 'Lira' }, {}, { publicUrl: 'https://masa.example.com' });
    const page = await table.look(table.players[0]!.user, ENGINE === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {});
    await page.getByTitle('Davet linki').click();
    const dialog = page.locator('dialog.invite');
    const link = await dialog.getByLabel('Davet linki').inputValue();
    expect(link).toMatch(/^https:\/\/masa\.example\.com\//);
    expect(link).toContain(table.slug);
    await dialog.getByRole('button', { name: 'Kopyala' }).click();
    await dialog.getByRole('button', { name: 'Kopyalandı' }).waitFor();
    // No other browser lets a page look at what was copied.
    if (ENGINE === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
    await shot(page, 'invite-link');
  });
});

describe('a small screen', () => {
  const look = async (page: Page, name: string) => {
    await page.waitForTimeout(400);
    await shot(page, name);
    expect(await fits(page), name).toBe(true);
  };
  it('holds the desk, the counter and the purse without anything over the edge', async () => {
    const table = await seat(heroes);
    await table.act('show_wares', { seller: 'Mirza', kind: 'general' });
    await table.act('give_items', { character: table.players[0]!.characterId, items: [], gp: 60 });
    for (const [name, view] of [['phone', PHONE], ['across', PHONE_ACROSS], ['tablet', { viewport: { width: 820, height: 1180 }, hasTouch: true }]] as const) {
      const gm = await table.look(table.gm, view);
      await button(gm, /Malları düzenle/).click();
      await gm.locator('dialog.shop').waitFor();
      await look(gm, `gm-shop-${name}`);
      await gm.locator('dialog.shop').getByRole('button', { name: 'Kapat' }).last().click();
      const start = gm.locator('.gm-quick').getByRole('button', { name: 'Savaş başlat' });
      if (!(await start.isVisible())) await button(gm, 'GM ekranı').click();
      await start.click();
      await gm.locator('.gm-map').nth(14).waitFor();
      await gm.locator('.gm-map').nth(3).scrollIntoViewIfNeeded();
      await look(gm, `gm-maps-${name}`);
      await gm.context().close();
    }
  });
});

describe('an English table', () => {
  it('has all of it in English', async () => {
    const table = await seat(heroes, {}, { language: 'en' });
    const gm = await table.look(table.gm);
    const player = await table.look(table.players[0]!.user);
    await gm.locator('.gm-quick').getByRole('button', { name: 'Deal area damage' }).click();
    await gm.locator('form.gm-form').getByText('Damage type').waitFor();
    await shot(gm, 'en-area');
    await table.act('deal_damage', { character: table.players[0]!.characterId, damage: '4', reason: 'a fall' });
    const resting = table.act('rest', { kind: 'short' });
    await player.getByRole('dialog', { name: 'Short Rest' }).waitFor();
    await shot(player, 'en-rest');
    const turkish = /[çğıöşüÇĞİÖŞÜ]/;
    for (const page of [gm, player]) expect((await page.locator('body').innerText()).split('\n').filter((line) => turkish.test(line) && !/Deneme masası/.test(line))).toEqual([]);
    await table.act('end_rest', {});
    await resting;
  });
});
