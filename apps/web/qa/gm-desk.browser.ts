import type { Locator, Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, fits, PHONE, stage } from './table.ts';

/** The Game Master's screen used by hand: rolls for the story, dangers for everyone, answers to some, a monster's turn and the columns; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

/** Opens one of the actions a GM reaches for most, and gives its form. */
const quick = async (gm: Page, name: string) => {
  await gm.locator('.gm-quick').getByRole('button', { name, exact: true }).click();
  return gm.locator('form.gm-form').first();
};
/** The input of a field of a form, by what stands over it. */
const field = (form: Locator, label: string) => form.locator(`.gm-field:has(> span:text-matches("^${label}$"))`).locator('select, input').first();
const apply = (gm: Page) => gm.getByRole('button', { name: 'Uygula' }).click();
const hpOf = async (page: Page): Promise<number> => {
  // The sheet comes a moment after the panel it stands in.
  await page.locator('#side-panel dt', { hasText: 'Sağlık Puanı' }).first().waitFor();
  return Number(/Sağlık Puanı\s*(\d+)/.exec(await page.locator('#side-panel').innerText())![1]);
};

describe('rolls and dangers of the story', () => {
  it('asks everyone at once for a group roll, and tells the GM what came of it', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const gm = await table.look(table.gm);
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    const form = await quick(gm, 'Bütün partiye zar attır');
    await field(form, 'Tür').selectOption({ label: 'Kabiliyet Denemesi' });
    await field(form, 'Beceri').selectOption('stealth');
    await form.locator('.gm-presets').getByRole('button', { name: '15' }).click();
    await field(form, 'Gerekçe').fill('Bekçinin yanından geçiş');
    await field(form, 'Hangi zar sayılsın').selectOption({ label: 'En düşük zar parti için sayılır' });
    await shot(gm, 'gm-group-form');
    await apply(gm);
    // Both have their die at the same moment, and read whom else the game waits for.
    for (const page of pages) await page.locator('.roll-button').waitFor();
    await pages[0]!.getByText('Herkes aynı anda atıyor. Beklenenler: Doran.').waitFor();
    await shot(pages[0]!, 'together');
    await pages[1]!.locator('.roll-button').click();
    await pages[0]!.locator('.roll-button').click();
    await form.locator('.notice', { hasText: /Lira/ }).waitFor();
    await shot(gm, 'gm-group-done');
  });

  it('rolls for somebody of the story, openly, in secret, or against a player', async () => {
    const table = await seat({ lira: 'Lira' });
    const [gm, player] = [await table.look(table.gm), await table.look(table.players[0]!.user)];
    const form = await quick(gm, 'Hikâyedeki biri için zar at');
    await field(form, 'Ad').fill('Muhafız Ros');
    await field(form, 'Zara eklenecek sayı').fill('4');
    await shot(gm, 'gm-npc-form');
    await apply(gm);
    await player.getByText('Muhafız Ros').first().waitFor();
    const before = await player.locator('.story').innerText();
    await form.getByLabel('Gizli: yalnız sen görürsün').check();
    await apply(gm);
    await form.locator('.notice', { hasText: 'Muhafız Ros' }).waitFor();
    await player.waitForTimeout(600);
    expect(await player.locator('.story').innerText()).toBe(before);
    await form.getByLabel('Gizli: yalnız sen görürsün').uncheck();
    await field(form, 'Karşısındaki oyuncu .isteğe bağlı.').selectOption({ label: 'Lira' });
    await field(form, 'Beceri').selectOption('insight');
    await apply(gm);
    await player.locator('.roll-button').click();
    await form.locator('.notice', { hasText: 'Lira' }).waitFor();
    await shot(gm, 'gm-npc-contest');
  });

  it('hurts the chosen of the party with one danger, by dice and by type', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const gm = await table.look(table.gm);
    const [lira, doran] = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await lira.locator('#side-panel').waitFor();
    await doran.locator('#side-panel').waitFor();
    const whole = [await hpOf(lira), await hpOf(doran)];
    const form = await quick(gm, 'Alan hasarı ver');
    await apply(gm);
    // What is missing is said in the GM's own words.
    await form.locator('.notice-warn', { hasText: 'Şu alanlar boş kalamaz' }).waitFor();
    await field(form, 'Gerekçe').fill('Çöken tavan');
    await form.locator('.cc-chip', { hasText: 'Lira' }).click();
    await field(form, 'Kabiliyet').selectOption('dex');
    await field(form, 'Zorluk Derecesi').fill('40');
    await field(form, 'Hasar .zar ya da sayı.').fill('1d4+1');
    await field(form, 'Hasar türü').selectOption('fire');
    await shot(gm, 'gm-area-form');
    await apply(gm);
    await lira.locator('.roll-button').click();
    await form.locator('.notice', { hasText: 'Lira' }).waitFor();
    await expect.poll(() => hpOf(lira)).toBeLessThan(whole[0]!);
    expect(await hpOf(doran)).toBe(whole[1]);

    await form.getByRole('button', { name: 'Kapat' }).click();
    const blow = await quick(gm, 'Hasar ver');
    await field(blow, 'Karakter').selectOption({ label: 'Doran' });
    await field(blow, 'Hasar .zar ya da sayı.').fill('1d4');
    await field(blow, 'Gerekçe').fill('Buzlu su');
    await shot(gm, 'gm-damage-form');
    await apply(gm);
    await expect.poll(() => hpOf(doran)).toBeLessThan(whole[1]!);
  });
});

describe('the answers to the players', () => {
  it('close only what the GM chose, and the rest once nothing is chosen', async () => {
    const table = await seat({ lira: 'Lira', doran: 'Doran' });
    const gm = await table.look(table.gm);
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    for (const [index, words] of ['Sandığı açıyorum.', 'Kapıyı dinliyorum.'].entries()) {
      await pages[index]!.locator('.composer textarea').first().fill(words);
      await pages[index]!.keyboard.press('Enter');
    }
    const whom = gm.getByRole('group', { name: 'Bu cevap kime?' });
    await whom.locator('.cc-chip').nth(1).waitFor();
    await whom.locator('.cc-chip', { hasText: 'Sandığı' }).click();
    await shot(gm, 'gm-answers');
    await gm.locator('#gm-narration').fill('Sandık boş.');
    await gm.keyboard.press('Enter');
    await gm.getByRole('tab', { name: 'Gelen (1)' }).waitFor();
    expect(await gm.locator('.gm-inbox').innerText()).toContain('Kapıyı');
    // Only one is left, so there is nobody to choose between.
    expect(await whom.count()).toBe(0);
    await gm.locator('.gm-detail summary', { hasText: 'Yanıtlananlar (1)' }).click();
    await gm.locator('.gm-detail', { hasText: 'Sandığı' }).waitFor();
    await gm.locator('#gm-narration').fill('Kapının ardı sessiz.');
    await gm.keyboard.press('Enter');
    await gm.getByRole('tab', { name: 'Gelen', exact: true }).waitFor();
  });

  it('grow with their box, and shrink again once they are sent', async () => {
    const table = await seat({ lira: 'Lira' });
    const gm = await table.look(table.gm);
    const box = gm.locator('#gm-narration');
    const tall = async () => (await box.boundingBox())!.height;
    const before = await tall();
    await box.fill(Array.from({ length: 9 }, (_, line) => `Satır ${line}`).join('\n'));
    await expect.poll(tall).toBeGreaterThan(before + 40);
    // However much is typed, the button to send it stays in sight.
    await box.fill(Array.from({ length: 80 }, (_, line) => `Satır ${line}`).join('\n'));
    const send = (await button(gm, 'Anlat').boundingBox())!;
    expect(send.y + send.height).toBeLessThanOrEqual(768);
    expect((await gm.locator('.story').boundingBox())!.height).toBeGreaterThan(100);
    await shot(gm, 'gm-grown');
    await box.fill('');
    await expect.poll(tall).toBeLessThan(before + 4);
  });
});

describe('the party at a glance', () => {
  it('shows under the mouse without opening the page of a character, and by a tap on a phone', async () => {
    const table = await seat({ lira: 'Lira' });
    const gm = await table.look(table.gm);
    await gm.getByRole('tab', { name: 'Parti' }).click();
    const peek = gm.locator('.gm-peek');
    expect(await peek.isVisible()).toBe(false);
    await gm.locator('.gm-member summary').hover();
    await peek.waitFor();
    expect(await peek.innerText()).toMatch(/Zırh Sınıfı \d+ · Pasif Tespit \d+ · Hız 30 ft/);
    await shot(gm, 'gm-peek');

    const phone = await table.look(table.gm, PHONE);
    await phone.locator('.topbar').waitFor();
    await phone.getByRole('button', { name: /GM ekranı/ }).first().tap();
    await phone.getByRole('tab', { name: 'Parti' }).tap();
    await phone.locator('.gm-member summary').tap();
    await phone.locator('.gm-member .gm-facts').last().waitFor();
    expect(await phone.locator('.gm-peek').isVisible()).toBe(false);
    expect(await fits(phone)).toBe(true);
    await shot(phone, 'gm-party-phone');
  });
});

describe('the monsters to choose from', () => {
  it('are narrowed by type and Challenge Rating, and one chosen before is not lost out of sight', async () => {
    const table = await seat({ lira: 'Lira' });
    const gm = await table.look(table.gm);
    const form = await quick(gm, 'Savaş başlat');
    await field(form, 'Yaratık türü').selectOption('dragon');
    await field(form, 'En çok CR').selectOption('2');
    const list = field(form, 'Canavar: .+ sonuç');
    const names = await list.locator('option').allInnerTexts();
    expect(names.length).toBeGreaterThan(2);
    for (const line of names.slice(1)) expect(line).toMatch(/· CR (0|1\/8|1\/4|1\/2|1|2) ·/);
    await list.selectOption({ index: 1 });
    await form.getByText(/^Toplam \d+ XP/).waitFor();
    await shot(gm, 'gm-sieve');
    const picked = await list.inputValue();
    await field(form, 'Yaratık türü').selectOption('beast');
    // It is still what the fight would begin with, so it still stands there.
    expect(await field(form, 'Canavar: .+ sonuç').inputValue()).toBe(picked);
  });
});
