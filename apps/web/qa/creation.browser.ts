import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { fits, PHONE, stage } from './table.ts';

/** Making a character: its steps, the dice of its scores and what is picked for the player already; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

const step = async (page: Page, name: string) => {
  await page.locator('.cc-step', { hasText: name }).first().click();
  await page.locator('.cc-body h2', { hasText: name }).waitFor({ state: 'attached' });
};
const begin = async (page: Page, cls = 'Fighter') => {
  await page.getByRole('button', { name: /Yeni karakter/ }).first().click();
  await page.getByRole('button', { name: 'Sıfırdan oluştur' }).click();
  await pick(page, cls);
};
const pick = (page: Page, name: string) => page.locator('.cc-body').getByRole('button', { name: new RegExp(`^${name}`) }).or(page.locator('.cc-body label', { hasText: new RegExp(`^${name}`) })).first().click();
const chips = (page: Page) => page.locator('.cc-body .cc-chip.picked, .cc-body [aria-pressed="true"]').allInnerTexts();

describe('making a character', () => {
  it('numbers its steps plainly, one after another', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await begin(page);
    await shot(page, 'cc-steps');
    const numbers = (await page.locator('.cc-step-number').allInnerTexts()).filter((text) => text !== '✓').map(Number);
    expect(numbers.every((number) => Number.isInteger(number))).toBe(true);
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b));
    await step(page, 'Ad ve eşya');
    // The name comes first.
    expect(await page.locator('.cc-body h3').first().innerText()).toMatch(/^Ad/);
    await shot(page, 'cc-name');
  });

  it.each([['a computer', {}], ['a phone', PHONE]])('names the classes under their pictures, on %s', async (_, device) => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, device);
    await page.getByRole('button', { name: /Yeni karakter/ }).first().click();
    await page.getByRole('button', { name: 'Sıfırdan oluştur' }).click();
    const names = page.locator('.tile-name');
    await names.first().waitFor();
    expect(await names.allInnerTexts()).toEqual(expect.arrayContaining(['Barbarian', 'Fighter', 'Sorcerer', 'Wizard']));
    expect(await names.count()).toBe(12);
    // Every name has room on its own tile.
    expect(await names.evaluateAll((all) => all.filter((name) => name.scrollWidth > name.parentElement!.clientWidth).length)).toBe(0);
    expect(await fits(page)).toBe(true);
    await shot(page, `cc-classes-${'isMobile' in device ? 'phone' : 'wide'}`);
  });

  it('has the weapons of the starting equipment picked for Weapon Mastery, and follows another choice of it', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await begin(page);
    await step(page, 'Silah Ustalığı');
    await expect.poll(async () => (await chips(page)).length).toBeGreaterThan(0);
    const first = await chips(page);
    expect(first.join()).toMatch(/Greatsword/);
    await shot(page, 'cc-mastery');
    await step(page, 'Ad ve eşya');
    await page.locator('.cc-body').getByText(/Longbow|Shortsword/).first().click();
    await step(page, 'Silah Ustalığı');
    const second = await chips(page);
    expect(second).not.toEqual(first);
    expect(second.join()).toMatch(/Longbow|Shortsword/);
  });

  it('keeps the masteries the player chose, whatever equipment is taken after', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await begin(page);
    await step(page, 'Silah Ustalığı');
    await expect.poll(async () => (await chips(page)).length).toBeGreaterThan(0);
    await page.locator('.cc-body .cc-chip.picked').first().click();
    await page.locator('.cc-body .cc-chip', { hasText: 'Battleaxe' }).click();
    const own = await chips(page);
    expect(own.join()).toMatch(/Battleaxe/);
    await step(page, 'Ad ve eşya');
    await page.locator('.cc-body').getByText(/Longbow|Shortsword/).first().click();
    await step(page, 'Silah Ustalığı');
    expect(await chips(page)).toEqual(own);
  });

  it('says where a skill that cannot be picked comes from', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await begin(page);
    await step(page, 'Geçmiş');
    await pick(page, 'Soldier');
    await step(page, 'Sınıf becerileri');
    const locked = page.locator('.cc-body .cc-chip', { hasText: 'Atletizm' });
    await locked.waitFor();
    expect(await locked.isDisabled()).toBe(true);
    expect(await locked.innerText()).toMatch(/Soldier/);
    await shot(page, 'cc-skills');
  });

  it('rolls 4d6 as often as the table allows, and lets the player go back to an earlier roll', async () => {
    const table = await seat({ lira: 'Lira' }, { abilityRolls: 3 });
    const page = await table.look(table.players[0]!.user);
    await begin(page);
    await step(page, 'Kabiliyetler');
    await page.locator('.cc-body .cc-chip', { hasText: /4d6|Zar/ }).first().click();
    await page.getByText('Bu masada 3 atış hakkın var, 3 kaldı.').waitFor();
    await page.getByRole('button', { name: 'Zarları at' }).click();
    for (const left of [2, 1]) {
      await page.getByText(`Bu masada 3 atış hakkın var, ${left} kaldı.`).waitFor();
      await page.getByRole('button', { name: 'Yeniden at' }).click();
    }
    await page.getByText('Bu masada 3 atış hakkın var, 0 kaldı.').waitFor();
    expect(await page.getByRole('button', { name: 'Yeniden at' }).isDisabled()).toBe(true);
    const rolls = page.getByRole('group', { name: 'Attıkların' }).locator('.cc-chip');
    expect(await rolls.count()).toBe(3);
    // The newest is taken at once, and an earlier one by a click.
    expect(await rolls.nth(2).getAttribute('aria-pressed')).toBe('true');
    await rolls.nth(0).click();
    expect(await rolls.nth(0).getAttribute('aria-pressed')).toBe('true');
    await shot(page, 'cc-rolls');
    // They are still there after the page is loaded again: leaving is no way to a new roll.
    await page.reload();
    await begin(page);
    await step(page, 'Kabiliyetler');
    await page.locator('.cc-body .cc-chip', { hasText: /4d6|Zar/ }).first().click();
    await page.getByText('Bu masada 3 atış hakkın var, 0 kaldı.').waitFor();
  });

  it('fits a phone', async () => {
    const table = await seat({ lira: 'Lira' }, { abilityRolls: 3 });
    const page = await table.look(table.players[0]!.user, PHONE);
    await begin(page);
    for (const name of ['Kabiliyetler', 'Sınıf becerileri', 'Silah Ustalığı', 'Ad ve eşya']) {
      await step(page, name);
      expect(await fits(page), name).toBe(true);
    }
    await shot(page, 'cc-phone');
  });
});

describe('a table that starts at a higher level', () => {
  it('is founded so in its settings, and hands a new character the levels to take one by one', async () => {
    const table = await seat({ lira: 'Lira' }, { startingLevel: 3 });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#side-panel').waitFor();
    // Lira was made at this table: she has the Experience Points for level 3 and is level 1 until her player says so.
    await expect.poll(() => page.locator('#side-panel').innerText()).toMatch(/900/);
    await shot(page, 'level-three');
    await page.locator('#side-panel').getByRole('button', { name: /[Ss]eviye/ }).first().click();
    await page.getByRole('button', { name: '2. seviyeye geç' }).click();
    await page.locator('#side-panel').getByText(/2\.\s*seviye/).first().waitFor();
    // The next one is there right away.
    await page.locator('#side-panel').getByRole('button', { name: /[Ss]eviye/ }).first().waitFor();
    const gm = await table.look(table.gm);
    await gm.getByRole('button', { name: 'Ayarlar' }).first().click();
    await gm.getByRole('button', { name: 'Masa ayarları' }).click();
    const settings = gm.getByRole('dialog', { name: 'Masa ayarları' });
    await settings.getByRole('button', { name: 'Karakterler', exact: true }).click();
    const picked = (title: string) => settings.locator('.cc-field', { has: gm.getByRole('heading', { name: title }) });
    await picked('4d6 ile Kabiliyet Puanı').getByText('3 atış', { exact: true }).click();
    await picked('Başlangıç seviyesi').getByText('5', { exact: true }).click();
    await settings.getByText('Yeni karakter 5. seviyeye yetecek XP ile gelir.').waitFor();
    await settings.getByText('Oyuncu en çok 3 kez atar').waitFor();
    await shot(gm, 'settings');
    await settings.locator('.table-settings-foot button[type="submit"]').click();
    await settings.waitFor({ state: 'detached' });
    // Saved for the table: its players read the same.
    await page.getByRole('button', { name: 'Ayarlar' }).first().click();
    await page.getByRole('button', { name: 'Masa ayarları' }).click();
    await page.getByRole('button', { name: 'Karakterler', exact: true }).click();
    await page.getByText('Oyuncu en çok 3 kez atar').waitFor();
    await page.getByText('Yeni karakter 5. seviyeye yetecek XP ile gelir.').waitFor();
  });
});
