import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** What an AI Game Master's table may ask for: the party's actions answered together, and a turn stopped by hand. */

// The Game Master of these tests answers when it is told to.
const turns = vi.hoisted((): Array<() => void> => []);
vi.mock('../../server/src/gm/gm.ts', () => ({
  runGmTurn: () => new Promise((resolve) => turns.push(() => resolve({ narration: 'Kapı gıcırdayarak açılır.', suggestions: [], durationMs: 0, costUsd: 0, modelCalls: 1 }))),
}));
afterEach(() => void turns.splice(0));

const { seat, shot } = stage();
const write = async (page: import('playwright').Page, text: string): Promise<void> => {
  await page.locator('#action').fill(text);
  await page.getByRole('button', { name: 'Gönder', exact: true }).click();
};

describe('the actions of a party', () => {
  it('are collected, shown to the others, changed, and answered together', async () => {
    const table = await seat({ lira: 'Lira', tavi: 'Tavi' }, { gm: 'ai', enemies: 'gm', gatherActions: 120 });
    const [ada, bora] = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user, PHONE)];
    // Only who is at the table is waited for, so Bora sits down first.
    await bora.locator('#action').waitFor();
    await write(ada, 'Kapıyı dinliyorum.');
    await ada.locator('.sent').getByText('Kapıyı dinliyorum.').waitFor();
    await ada.getByText('1/2 oyuncu eylemini gönderdi').waitFor();
    await bora.locator('.round-said').getByText('Kapıyı dinliyorum.').waitFor();
    expect(await bora.locator('.round-said b').innerText()).toBe('Lira');
    expect(await bora.getByText('sn sonra başlar').isVisible()).toBe(true);
    // Who has said nothing has nothing to hurry.
    expect(await bora.getByRole('button', { name: 'Beklemeden devam et' }).count()).toBe(0);
    expect(await fits(bora)).toBe(true);
    await shot(ada, 'round-sent');
    await shot(bora, 'round-others');

    await ada.locator('.sent').getByRole('button', { name: 'Değiştir' }).click();
    await bora.locator('.round-said').waitFor({ state: 'detached' });
    expect(await ada.locator('#action').inputValue()).toBe('Kapıyı dinliyorum.');
    await write(ada, 'Kapıyı açıyorum.');
    expect(turns).toHaveLength(0);
    await bora.locator('.round-said').getByText('Kapıyı açıyorum.').waitFor();
    await write(bora, 'Feneri tutuyorum.');
    await ada.getByText('GM düşünüyor…').waitFor();
    expect(turns).toHaveLength(1);
    turns[0]!();
    for (const page of [ada, bora]) {
      await page.getByText('Kapı gıcırdayarak açılır.').waitFor();
      for (const text of ['Kapıyı açıyorum.', 'Feneri tutuyorum.']) expect(await page.locator('.entry').getByText(text).count()).toBe(1);
    }
  });

  it('are not waited for any longer when one of them says so', async () => {
    const table = await seat({ lira: 'Lira', tavi: 'Tavi' }, { gm: 'ai', enemies: 'gm', gatherActions: 120 });
    const [ada, bora] = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await bora.locator('#action').waitFor();
    await write(ada, 'Kapıyı dinliyorum.');
    await ada.getByRole('button', { name: 'Beklemeden devam et' }).click();
    await bora.getByText('GM düşünüyor…').waitFor();
    expect(turns).toHaveLength(1);
  });
});

describe('a turn of the Game Master', () => {
  it('is stopped with a button where the table allows it', async () => {
    const table = await seat({ lira: 'Lira' }, { gm: 'ai', enemies: 'gm', gmCancel: true });
    const ada = await table.look(table.players[0]!.user, PHONE);
    await write(ada, 'Kapıyı dinliyorum.');
    await ada.getByText('GM düşünüyor…').waitFor();
    await shot(ada, 'gm-stop');
    await ada.getByRole('button', { name: 'Durdur', exact: true }).click();
    await ada.getByText('Ada GM’in turunu durdurdu.').waitFor();
    await ada.getByText('GM düşünüyor…').waitFor({ state: 'detached' });
    await write(ada, 'Yeniden dinliyorum.');
    await expect.poll(() => turns.length).toBe(2);
  });

  it('has no such button otherwise', async () => {
    const table = await seat({ lira: 'Lira' }, { gm: 'ai', enemies: 'gm' });
    const ada = await table.look(table.players[0]!.user);
    await write(ada, 'Kapıyı dinliyorum.');
    await ada.getByText('GM düşünüyor…').waitFor();
    expect(await ada.getByRole('button', { name: 'Durdur', exact: true }).count()).toBe(0);
  });
});
