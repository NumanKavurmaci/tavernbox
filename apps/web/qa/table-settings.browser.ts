import { describe, expect, it } from 'vitest';
import { PHONE, PHONE_ACROSS, fits, stage } from './table.ts';

/** The table settings by category, and which rulebooks each answer follows; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const WIDE = { viewport: { width: 1366, height: 900 } };
const PAGES = {
  tr: ['Hikâye', 'Karakterler', 'Savaş', 'Büyü ve eşya', 'Dinlenme', 'Zar ve tempo', 'Yapay zekâ GM'],
  en: ['Story', 'Characters', 'Combat', 'Magic and items', 'Rest', 'Dice and pace', 'AI GM'],
} as const;

const openSettings = async (page: import('playwright').Page, language: 'tr' | 'en' = 'tr') => {
  await page.getByRole('button', { name: language === 'tr' ? 'Ayarlar' : 'Settings' }).first().click();
  await page.getByRole('button', { name: language === 'tr' ? 'Masa ayarları' : 'Table settings' }).click();
  return page.locator('dialog.by-category');
};

describe('the table settings', () => {
  for (const [screen, options, language] of [['wide', WIDE, 'tr'], ['phone', PHONE, 'tr'], ['phone-en', PHONE, 'en'], ['across', PHONE_ACROSS, 'tr']] as const) {
    it(`have a page for each category that fits the screen (${screen})`, async () => {
      const table = await seat({ lira: 'Lira' }, {}, { language });
      const page = await table.look(table.gm, options);
      const settings = await openSettings(page, language);
      for (const [index, name] of PAGES[language].entries()) {
        await settings.getByRole('button', { name, exact: true }).click();
        expect(await settings.locator('.cc-field').count()).toBeGreaterThan(1);
        expect(await fits(page)).toBe(true);
        // Nothing of a page is cut off at the side, and the buttons under it stay in reach.
        expect(await settings.locator('.table-settings-body').evaluate((body) => body.scrollWidth <= body.clientWidth)).toBe(true);
        expect(await settings.locator('.table-settings-foot button[type="submit"]').isVisible()).toBe(true);
        await shot(page, `settings-${screen}-${index}`);
      }
    });
  }

  it('tell which rulebooks the picked answer follows, and what they say', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.gm, WIDE);
    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'Dinlenme', exact: true }).click();
    const rests = settings.locator('.cc-field', { has: page.getByRole('heading', { name: 'Uzun Dinlenme sınırı' }) });
    expect(await rests.locator('.rule-badge').innerText()).toBe('5.5e');
    await rests.locator('.rule-badge').hover();
    const tip = page.getByRole('tooltip');
    await tip.getByText('24 saatte en çok bir').waitFor();
    // On top of the dialog, where it can be read.
    expect(await tip.evaluate((note) => note.closest('dialog') !== null)).toBe(true);
    await shot(page, 'settings-tip-badge');
    await rests.getByRole('button', { name: 'Sınırsız' }).hover();
    await tip.getByText('istediği an').waitFor();
    expect(await tip.innerText()).toContain('Ev kuralı');
    await shot(page, 'settings-tip-answer');
    await rests.getByRole('button', { name: 'Sınırsız' }).click();
    expect(await rests.locator('.rule-badge').innerText()).toBe('Ev kuralı');
    // What was picked on one page is kept while another is read.
    await settings.getByRole('button', { name: 'Savaş', exact: true }).click();
    await settings.getByRole('button', { name: 'Dinlenme', exact: true }).click();
    expect(await rests.locator('.picked').innerText()).toBe('Sınırsız');
  });

  it('open the note at a tap on a phone', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.gm, PHONE);
    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'Savaş', exact: true }).tap();
    await settings.locator('.cc-field', { has: page.getByRole('heading', { name: 'Yüksekten atış' }) }).locator('.rule-badge').tap();
    await page.getByRole('tooltip').getByText('yüksekte durmak').waitFor();
    await shot(page, 'settings-tip-phone');
  });

  it('are read, and not changed, by the players', async () => {
    const table = await seat({ lira: 'Lira' }, { longRests: 'anytime' });
    const page = await table.look(table.players[0]!.user, WIDE);
    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'Dinlenme', exact: true }).click();
    await settings.getByText('istediği an').waitFor();
    expect(await settings.locator('.cc-chip').count()).toBe(0);
    expect(await settings.locator('button[type="submit"]').count()).toBe(0);
    await shot(page, 'settings-player');
  });
});

describe('a new party', () => {
  it('is founded with what was picked on any of the pages', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.gm, WIDE, '/');
    await page.getByPlaceholder('Partinin adı').fill('Yeni masa');
    await page.getByRole('button', { name: 'Devam', exact: true }).click();
    const settings = page.locator('dialog.by-category');
    await settings.getByText('Bir oyuncu').click();
    await settings.getByRole('button', { name: 'Savaş', exact: true }).click();
    // The seat was given to a player on the page before, so this is asked now.
    await settings.getByRole('heading', { name: 'Düşmanları kim oynar?' }).waitFor();
    await settings.getByRole('button', { name: 'Büyü ve eşya', exact: true }).click();
    await settings.locator('.cc-field', { has: page.getByRole('heading', { name: 'Büyü malzemeleri' }) }).getByRole('button', { name: 'Açık' }).click();
    await shot(page, 'settings-founding');
    await settings.getByRole('button', { name: 'Partiyi kur' }).click();
    await settings.waitFor({ state: 'detached' });
    const { parties } = await table.gm.call<{ parties: Array<{ name: string; settings: { current: Record<string, unknown> } }> }>('GET', '/api/me');
    expect(parties.find(({ name }) => name === 'Yeni masa')!.settings.current).toMatchObject({ gm: 'player', spellComponents: true });
  });
});
