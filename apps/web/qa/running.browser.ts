import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, stage } from './table.ts';

/** What lasts on a character, and the numbers it changes, as its player sees them in a fight; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const open = (page: Page, tab: RegExp) => page.locator('.move-tabs').getByRole('tab', { name: tab }).click();

describe('what runs on a character', () => {
  it('is listed at the head of the turn, and a spell shows one button', async () => {
    const table = await seat({ herald: 'Maren' });
    const page = await table.look(table.players[0]!.user, { viewport: { width: 1600, height: 1000 } });
    await page.locator('#side-panel').waitFor();
    await table.fight([page], 'rat');
    await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300 });
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, temp_hp: 300 });
    await table.myTurn(page);
    expect(await page.locator('.turn-running').count()).toBe(0);
    await open(page, /Büyü/);
    await page.locator('.move-bar .tile[aria-label^="Bless"]').click();
    await page.locator('.combat-order, .initiative, .map-token[role="button"]').first().waitFor();
    await page.locator('.map-token[role="button"]:not([data-id="rat-1"])').first().click();
    await button(page, 'Büyüyü onayla').click();
    await page.locator('.turn-running', { hasText: 'Bless' }).waitFor();
    await shot(page, 'running-bless');
  });

  it('is in the damage the weapon says', async () => {
    const table = await seat({ korg: 'Korg' });
    const page = await table.look(table.players[0]!.user, { viewport: { width: 1600, height: 1000 } });
    await page.locator('#side-panel').waitFor();
    await table.fight([page], 'rat');
    await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300 });
    await table.myTurn(page);
    const bonus = async (): Promise<number> => {
      await open(page, /Saldırı/);
      await page.locator('.move-bar .tile[aria-label^="Greataxe"]').first().hover();
      const text = await page.getByRole('tooltip').innerText();
      await page.mouse.move(5, 5);
      return Number(/1d12\s*\+\s*(\d+)/.exec(text)![1]);
    };
    const calm = await bonus();
    await open(page, /Özellik/);
    await page.locator('.move-bar .tile[aria-label^="Rage"]').click();
    await button(page, 'Kullan').click();
    await page.locator('.turn-running, .turn-head', { hasText: 'Rage' }).first().waitFor();
    await page.waitForTimeout(800);
    expect(await bonus()).toBe(calm + 2);
    await shot(page, 'running-rage');
  });
});
