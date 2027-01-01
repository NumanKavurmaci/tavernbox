import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** The Ready action, at a table that plays with it: its button, its panel, and the question when the moment comes. */

const { seat, shot } = stage();

describe('the Ready action', () => {
  for (const [screen, options, when, told] of [
    ['wide', { viewport: { width: 1600, height: 1000 } }, 'Bir düşman menzilime girince', 'Rat menziline girdi.'],
    ['phone', PHONE, 'Bir düşman saldırınca', 'Rat saldırdı.'],
  ] as const) {
    it(`holds an attack back and asks before it is let go (${screen})`, async () => {
      const table = await seat({ lira: 'Lira' }, { readyAction: true });
      const page = await table.look(table.players[0]!.user, options);
      await table.fight([page], 'rat');
      await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300, x: 6, y: 6 });
      await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, temp_hp: 300 });
      await table.myTurn(page);
      await page.locator('.move-tabs').getByRole('tab', { name: /Diğer/ }).click();
      await page.locator('.move-bar .tile[aria-label^="Hazırlan"]').click();
      const panel = page.getByRole('group', { name: 'Hazırlan' });
      // The weapon in hand is the one it starts with, and who is near already is said not to count.
      await panel.getByText('Şu an menzilinde olan düşman sayılmaz', { exact: false }).waitFor();
      await panel.getByRole('button', { name: when }).click();
      const what = panel.getByLabel('Ne yapacaksın?');
      await what.selectOption({ label: 'Greatsword · 5 ft' });
      await shot(page, `ready-panel-${screen}`);
      expect(await fits(page)).toBe(true);
      await panel.getByRole('button', { name: 'Hazır bekle' }).click();
      await page.getByText(/^Hazır: Greatsword/).first().waitFor({ state: screen === 'wide' ? 'visible' : 'attached' });
      await page.getByRole('button', { name: /^Turu bitir/ }).click();
      await page.getByText(`Beklediğin an: ${told}`).waitFor();
      await shot(page, `ready-asked-${screen}`);
      await page.getByRole('button', { name: 'Kullan', exact: true }).click();
      await page.locator('.roll-button').click();
      await page.locator('.fight-lines', { hasText: /Lira beklediği anı buldu ve Greatsword kullanıyor/ }).first().waitFor();
    });
  }

  it('has no button of its own at a table that plays without it', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, { viewport: { width: 1600, height: 1000 } });
    await table.fight([page], 'rat');
    await table.myTurn(page);
    await page.locator('.move-tabs').getByRole('tab', { name: /Diğer/ }).click();
    await page.locator('.move-bar .tile[aria-label^="Hazırlan"]').click({ force: true });
    expect(await page.getByLabel('Ne yapacaksın?').count()).toBe(0);
  });
});
