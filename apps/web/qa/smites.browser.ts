import { describe, expect, it } from 'vitest';
import { PHONE, button, fits, stage } from './table.ts';

/** A Paladin looks for the smites among the spells, though the rules cast them on a hit; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

describe('a Paladin’s smites', () => {
  for (const [screen, options] of [['wide', { viewport: { width: 1600, height: 1000 } }], ['phone', PHONE]] as const) {
    it(`stand in the spell tab and ready an attack (${screen})`, async () => {
      const table = await seat();
      const { user } = table.players[0]!;
      const page = await table.look(user, options, '/');
      const setup = { heroes: [{ ready: 'aldric' }], level: 5, monsters: [{ monster: 'brown-bear', count: 1 }], theme: 'grass', light: 'bright' };
      await page.evaluate((drawn) => localStorage.setItem('dnd.practice', drawn), JSON.stringify(setup));
      await page.goto(`${table.base}/?mock=savas`);
      await button(page, 'Dövüşü başlat').click();
      const smite = (name: string) => page.locator(`.move-bar .tile[aria-label^="${name}"]`);
      const mine = () => page.getByText(/^Sıra sende/).first().isVisible().catch(() => false);
      let far = false;
      for (let tries = 0; tries < 80; tries += 1) {
        await page.locator('.roll-button').click({ timeout: 80 }).catch(() => {});
        await page.getByRole('button', { name: 'Şimdi kullanma' }).click({ timeout: 80 }).catch(() => {});
        if (await mine()) {
          await page.locator('.move-tabs').getByRole('tab', { name: /Büyü/ }).click();
          await smite('Divine Smite').waitFor();
          await smite('Searing Smite').waitFor();
          await smite('Shining Smite').waitFor();
          if ((await smite('Divine Smite').getAttribute('aria-disabled')) !== 'true') break;
          // Nobody is beside the Paladin yet: the smites wait for the bear to come.
          if (!far) await shot(page, `smite-far-${screen}`);
          far = true;
          await button(page, 'Turu bitir').click({ timeout: 1000 }).catch(() => {});
        }
        await page.waitForTimeout(150);
      }
      if (screen === 'wide') {
        await smite('Shining Smite').hover();
        await page.locator('.move-tip').getByText(/Saldırın isabet edince/).waitFor();
        await shot(page, 'smite-tip');
      }
      await smite('Divine Smite').click();
      const panel = page.locator('.turn-target');
      await panel.getByText('Longsword: kime?').waitFor();
      // The casting without a slot comes first.
      expect(await panel.getByRole('button', { name: /Divine Smite.*harcamadan/ }).getAttribute('aria-pressed')).toBe('true');
      await panel.getByRole('button', { name: 'Unarmed Strike' }).click();
      await panel.getByText('Unarmed Strike: kime?').waitFor();
      expect(await panel.getByRole('button', { name: /Divine Smite.*harcamadan/ }).getAttribute('aria-pressed')).toBe('true');
      await panel.getByRole('button', { name: 'Longsword' }).click();
      await shot(page, `smite-panel-${screen}`);
      expect(await fits(page)).toBe(true);
      const foe = page.locator('.map-token[role="button"][data-id^="brown-bear"]');
      await foe.click();
      if (screen === 'phone') await foe.click();
      for (let rolls = 0; rolls < 12; rolls += 1) {
        await page.locator('.roll-button').click({ timeout: 300 }).catch(() => {});
        await page.waitForTimeout(200);
      }
      await page.locator('.fight-lines', { hasText: /Longsword ile saldırıyor/ }).first().waitFor();
      await shot(page, `smite-done-${screen}`);
    }, 90_000);
  }
});
