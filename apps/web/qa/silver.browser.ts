import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** The table rule that counts Silver Pieces: the purse, the counter and what friends hand each other. */

const { seat, shot } = stage();

describe('a table that counts silver', () => {
  it('shows and pays prices in GP and SP', async () => {
    const table = await seat({ lira: 'Lira', tavi: 'Tavi' }, { silver: true });
    const page = await table.look(table.players[0]!.user, PHONE);
    await table.act('give_items', { character: table.players[0]!.characterId, gp: 2.5 });
    await table.act('show_wares', { seller: 'Mirza', kind: 'general' });
    await page.getByRole('button', { name: /Mirza/ }).first().click();
    const shop = page.locator('dialog.shop');
    const before = await shop.locator('.shop-purse').innerText();
    expect(before).toMatch(/GP 5 SP/);
    await shop.getByText('Silahlar').click();
    await shop.getByRole('button', { name: 'Satın al: Quarterstaff, 2 SP' }).click();
    await shot(page, 'silver-shop');
    expect(await fits(page)).toBe(true);
    await shop.getByRole('button', { name: '2 SP öde' }).click();
    await shop.locator('.shop-purse').getByText(/GP 3 SP/).waitFor();
  });

  it('lets a player hand over silver', async () => {
    const table = await seat({ lira: 'Lira', tavi: 'Tavi' }, { silver: true });
    const page = await table.look(table.players[0]!.user);
    await page.getByRole('tab', { name: 'Eşyalar' }).click();
    await page.getByRole('button', { name: 'Altın ver' }).click();
    await page.getByLabel('Kaç GP?').fill('0.5');
    await shot(page, 'silver-give');
    await page.getByRole('button', { name: 'Tavi', exact: true }).last().click();
    await page.locator('.coins').getByText(/GP 5 SP/).waitFor();
  });
});
