import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, stage } from './table.ts';

/** A Barbarian's Rage as its player sees and hears it; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

declare global {
  interface Window {
    voices: string[];
  }
}
/** Notes the kind of every tone the page plays from now on: only the roar of a Rage is made of saws here. */
const listen = (page: Page): Promise<void> =>
  page.evaluate(() => {
    window.voices = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (this: OscillatorNode, ...when) {
      window.voices.push(this.type);
      return start.apply(this, when);
    };
  });
/** Whether this computer lets a page be heard: where it has no sound card, Firefox waits for one. */
const audible = (page: Page): Promise<boolean> =>
  page.evaluate(async () => {
    const context = new AudioContext();
    await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 2000))]);
    return context.state === 'running';
  });
const roars = (page: Page): Promise<number> => page.evaluate(() => window.voices.splice(0).filter((type) => type === 'sawtooth').length);

describe('a Rage', () => {
  it('roars as it begins, says that it is still on, and is kept going by an attack alone', async () => {
    const table = await seat({ korg: 'Korg' });
    const page = await table.look(table.players[0]!.user, { viewport: { width: 1600, height: 1000 } });
    await page.locator('#side-panel').waitFor();
    await table.fight([page], 'rat');
    await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300 });
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, temp_hp: 300 });
    const rage = page.locator('.move-bar .tile[aria-label^="Rage"]');
    const open = (tab: RegExp) => page.locator('.move-tabs').getByRole('tab', { name: tab }).click();
    const attack = async (): Promise<void> => {
      await open(/Saldırı/);
      await page.locator('.move-bar .tile[aria-label^="Greataxe"]').first().click();
      await page.locator('.map-token[role="button"][data-id="rat-1"]').click();
      await page.locator('.roll-button').click();
      await page.locator('.fight-lines', { hasText: /Korg, Rat'a Greataxe ile saldırıyor/ }).first().waitFor();
      await page.waitForTimeout(1000);
    };
    const nextTurn = async (): Promise<void> => {
      await button(page, 'Turu bitir').click();
      await page.waitForTimeout(1000);
      await table.myTurn(page);
    };

    await table.myTurn(page);
    await listen(page);
    await open(/Özellik/);
    await rage.click();
    await button(page, 'Kullan').click();
    await page.locator('.fight-lines', { hasText: 'Korg Rage kullanıyor.' }).first().waitFor();
    if (await audible(page)) await expect.poll(() => roars(page)).toBeGreaterThan(0);
    await nextTurn();

    await page.getByText('Rage sürüyor; saldırmadan bitirirsen söner').waitFor();
    // The Rage is on: the button only keeps it going, and says when that is not needed.
    await open(/Özellik/);
    expect(await rage.getAttribute('aria-label')).toContain('sürdür');
    await rage.click();
    await page.getByText(/Bir düşmana saldırı atışı yapman onu kendiliğinden uzatır, ıskalasan da/).first().waitFor();
    await shot(page, 'rage-on');
    await button(page, 'Kullan').click();
    await page.locator('.fight-lines', { hasText: "Korg Bonus Aksiyonuyla Rage'i sürdürüyor." }).first().waitFor();
    await page.waitForTimeout(500);
    expect(await roars(page)).toBe(0);
    await nextTurn();

    // Hit or miss, the attack has kept it going: there is nothing left to press.
    await attack();
    await page.getByText('Rage sürüyor', { exact: true }).waitFor();
    await open(/Özellik/);
    await rage.hover();
    await page.getByRole('tooltip').getByText('Rage’in sonraki turunun sonuna kadar sürüyor.').waitFor();
    await shot(page, 'rage-kept');
    await nextTurn();
    await open(/Özellik/);
    expect(await rage.getAttribute('aria-label')).toContain('sürdür');
  });
});
