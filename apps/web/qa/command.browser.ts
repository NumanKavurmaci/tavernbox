import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** The words of Command are told apart by a picture each; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

describe('the words of Command', () => {
  for (const [screen, options] of [['wide', {}], ['phone', PHONE]] as const) {
    it(`have a picture each, and the picked one is cast (${screen})`, async () => {
      const table = await seat({ herald: 'Maren' });
      const page = await table.look(table.players[0]!.user, options);
      await table.fight([page]);
      await table.myTurn(page);
      await page.locator('.move-tabs').getByRole('tab', { name: /Büyü/ }).click();
      await page.locator('.move-bar .tile[aria-label^="Command"]').click();
      const words = page.locator('.turn-target .turn-buttons').getByRole('button', { name: /^(Halt|Grovel|Flee|Approach|Drop)$/ });
      await words.first().waitFor();
      expect(await words.allInnerTexts()).toEqual(['Halt', 'Grovel', 'Flee', 'Approach', 'Drop']);
      const drawn = await words.locator('.icon path').evaluateAll((paths) => paths.map((path) => path.getAttribute('d')));
      expect(new Set(drawn).size).toBe(5);
      const grovel = words.filter({ hasText: 'Grovel' });
      await grovel.click();
      expect(await grovel.getAttribute('aria-pressed')).toBe('true');
      expect(await fits(page)).toBe(true);
      await grovel.scrollIntoViewIfNeeded();
      await shot(page, `command-${screen}`);
      const foe = page.locator('.map-token[role="button"][data-id^="rat"]').first();
      await foe.click();
      await page.getByRole('button', { name: 'Büyüyü onayla' }).click();
      await page.locator('.fight-lines', { hasText: /Command/ }).first().waitFor();
    }, 60_000);
  }
});
