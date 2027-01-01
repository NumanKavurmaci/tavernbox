import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** What a player sees when the page itself breaks; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

describe('a screen that broke', () => {
  it('says what to do, tells the host and gives the error to copy', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, PHONE);
    await page.getByRole('button').first().waitFor();
    const told = page.waitForRequest((request) => request.url().endsWith('/api/crash'));
    // An answer no version of the server gives: the lobby cannot draw it.
    await page.route('**/api/me', (route) => route.fulfill({ json: { user: { id: 'x', username: 'Ada' } } }));
    await page.goto(new URL('/', page.url()).toString());
    await page.getByRole('heading', { name: 'Ekran bir hatayla karşılaştı' }).waitFor();
    expect((await told).postDataJSON()).toMatchObject({ message: expect.stringMatching(/^TypeError/), version: expect.stringMatching(/^\d+\.\d+\.\d+/), page: '/' });
    expect((await (await told).response())?.status()).toBe(200);
    expect(await fits(page)).toBe(true);
    await shot(page, 'crash-phone');
    const report = new URL((await page.getByRole('link', { name: 'GitHub’da bildir' }).getAttribute('href'))!);
    expect(report.searchParams.get('details')).toContain('TypeError');

    await page.unroute('**/api/me');
    await page.getByRole('button', { name: 'Sayfayı yenile' }).click();
    await page.getByText('Deneme masası').first().waitFor();
  });

  it('is shown too when a part of the page cannot be fetched', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(null, {}, '/');
    await page.route('**/assets/App-*.js', (route) => route.fulfill({ status: 404, body: '' }));
    await page.reload();
    await page.getByRole('heading', { name: 'Ekran bir hatayla karşılaştı' }).waitFor();
  });
});
