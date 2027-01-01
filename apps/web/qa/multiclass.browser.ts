import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** A level in a new class: picked on the level-up screen, and on the character's pages from then on. */

const { seat, shot } = stage();

const choice = (page: Page, name: string, within = '.cc-body') => page.locator(within).getByRole('button', { name: new RegExp(`^${name}`) }).or(page.locator(`${within} label`, { hasText: new RegExp(`^${name}`) })).first();
const spells = (page: Page, title: string) => page.locator('.cc-body section, .cc-body fieldset, .cc-body .cc-field').filter({ has: page.getByRole('heading', { name: new RegExp(`^${title}`) }) }).last();

describe('a level in another class', () => {
  for (const [screen, device] of [
    ['wide', { viewport: { width: 1366, height: 900 } }],
    ['phone', PHONE],
  ] as const) {
    it(`is taken on the level-up screen, and each class prepares its own spells (${screen})`, async () => {
      const table = await seat({ maren: 'Maren' });
      const page = await table.look(table.players[0]!.user, device);
      await table.act('award_xp', { amount: 300, reason: 'yol' });
      await page.getByRole('button', { name: 'Seviye atla' }).first().click();
      await page.getByText('Bu seviye hangi sınıfta?').waitFor();
      // The new classes are folded away: most levels are in the class the character has.
      expect(await choice(page, 'Druid').isVisible()).toBe(false);
      await page.locator('.cc-more summary').click();
      await shot(page, `multi-classes-${screen}`);
      // A Wizard needs Intelligence 13, and Maren has 10.
      expect(await choice(page, 'Wizard', '.cc-more').getAttribute('aria-disabled')).toBe('true');
      await choice(page, 'Druid', '.cc-more').click();
      await page.getByText('Druid 1. seviyede ne kazanır?').waitFor();
      expect(await fits(page)).toBe(true);
      await page.getByRole('button', { name: 'İleri' }).click();
      await page.getByRole('button', { name: 'Warden' }).or(page.getByRole('radio', { name: 'Warden' })).first().click();
      await page.getByRole('button', { name: 'İleri' }).click();
      for (const [title, wanted] of [['Bazbüyüler', ['Druidcraft', 'Shillelagh']], ['Hazır büyüler', ['Entangle', 'Goodberry', 'Thunderwave', 'Faerie Fire']]] as const) {
        for (const name of wanted) await spells(page, title).getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
      }
      await shot(page, `multi-spells-${screen}`);
      await page.getByRole('button', { name: '2. seviyeye geç' }).click();
      await page.getByText(/Cleric 1 \/ Druid 1/).first().waitFor({ state: 'attached' });
      await shot(page, `multi-sheet-${screen}`);

      await table.act('rest', { kind: 'long' });
      if (screen === 'phone') await page.getByRole('button', { name: 'Karakter', exact: true }).click();
      await page.getByRole('tab', { name: /Büyüler/ }).click();
      await shot(page, `multi-rested-${screen}`);
      await page.getByRole('button', { name: /hazırla/i }).first().click();
      await page.getByText('Hangi sınıfın büyüleri?').waitFor();
      await shot(page, `multi-prepare-${screen}`);
      // A Druid's list, and not what the Cleric has of its own.
      await choice(page, 'Druid').click();
      await spells(page, 'Hazır büyüler').getByRole('button', { name: /^Entangle/ }).first().click();
      await spells(page, 'Hazır büyüler').getByRole('button', { name: /^Longstrider/ }).first().click();
      await shot(page, `multi-prepare-druid-${screen}`);
      expect(await fits(page)).toBe(true);
      await page.getByRole('button', { name: 'Büyüleri hazırla' }).click();
      await page.getByText(/Maren.*Longstrider/).first().waitFor({ state: 'attached' });
    });
  }
  it('is not asked about at a table that plays without it', async () => {
    const table = await seat({ maren: 'Maren' }, { multiclass: false });
    const page = await table.look(table.players[0]!.user);
    await table.act('award_xp', { amount: 300, reason: 'yol' });
    await page.getByRole('button', { name: 'Seviye atla' }).first().click();
    await page.getByText('Cleric 2. seviyede ne kazanır?').waitFor();
    expect(await page.getByText('Bu seviye hangi sınıfta?').count()).toBe(0);
  });
});
