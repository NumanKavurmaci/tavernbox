import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { PHONE, button, fits, stage, type Table } from './table.ts';

/** The spell components rule on the screens; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const WIDE = { viewport: { width: 1366, height: 900 } };
const SCREENS = [['wide', WIDE], ['phone', PHONE]] as const;
const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

const act = async (table: Table, name: string, args: Record<string, unknown>): Promise<string> => {
  const done = await table.act(name, args);
  if (!done.ok) throw new Error(done.text);
  return done.text;
};
/** A Cleric whose Holy Symbols are gone: its own and that of its background. */
const bare = async (language: 'tr' | 'en' = 'tr') => {
  const table = await seat({ maren: 'Maren' }, { spellComponents: true }, { language });
  const { user, characterId } = table.players[0]!;
  await act(table, 'take_items', { character: characterId, items: [{ index: 'amulet', count: 2 }] });
  return { table, user, characterId };
};
const openTab = async (page: Page, name: string): Promise<void> => {
  const tab = page.getByRole('tab', { name });
  await page.locator('#side-panel').waitFor({ state: 'attached' });
  // On a phone the panel waits behind a button.
  if (page.viewportSize()!.width < 600 && !(await tab.isVisible())) await page.locator('.side-toggle').click();
  await tab.click();
};
const spell = (page: Page, name: string) => page.locator('#side-panel .spell-list > li', { has: page.locator('.spell-head', { hasText: name }) }).first();

describe('the table setting', () => {
  it('U1: stands with magic and items, comes switched off, and keeps what the founder picks', async () => {
    const table = await seat({ maren: 'Maren' });
    const page = await table.look(table.gm, WIDE);
    const open = async () => {
      await page.getByRole('button', { name: /Ayarlar/ }).first().click();
      await page.getByRole('button', { name: 'Masa ayarları' }).or(page.getByRole('tab', { name: 'Masa ayarları' })).first().click();
      await page.locator('.table-settings').getByRole('button', { name: 'Büyü ve eşya' }).click();
    };
    const setting = page.locator('.table-settings .cc-field', { has: page.getByRole('heading', { name: 'Büyü malzemeleri' }) });
    const picked = () => setting.locator('[aria-pressed="true"], .picked').first().innerText();
    await open();
    expect(await picked()).toContain('Kapalı');
    await setting.getByRole('button', { name: 'Açık' }).click();
    await setting.scrollIntoViewIfNeeded();
    await shot(page, 'setting');
    await page.locator('.table-settings').getByRole('button', { name: 'Kaydet' }).click();
    await setting.waitFor({ state: 'detached' });
    await page.reload();
    await open();
    expect(await picked()).toContain('Açık');
  });
});

describe('a spell whose components are lacking', () => {
  for (const [screen, options] of SCREENS) {
    it(`U2, U3, U4, U10: is dimmed and says the same on the sheet, beside the message box and in a fight (${screen})`, async () => {
      const { table, user } = await bare();
      const page = await table.look(user, options);
      const why = 'Eksik malzeme: Amulet (5 GP).';
      await openTab(page, 'Büyüler');
      const bless = spell(page, 'Bless');
      expect(await bless.getAttribute('class')).toContain('spell-lacking');
      // No gestures over a focus: Healing Word goes on as ever.
      expect((await spell(page, 'Healing Word').getAttribute('class')) ?? '').not.toContain('spell-lacking');
      await bless.locator('.spell-head').click();
      await bless.getByText(why).waitFor();
      await bless.getByText('Bileşenler: V, S, M (en az 5 GP değerinde bir kutsal sembol)').waitFor();
      expect(await bless.getByRole('button', { name: 'Mesaja ekle' }).count()).toBe(0);
      await shot(page, `sheet-${screen}`);
      expect(await fits(page)).toBe(true);
      const long = spell(page, 'Shield of Faith');
      await long.locator('.spell-head').click();
      await long.getByText('Büyü odağı ya da Component Pouch gerekir, üzerinde ikisi de yok.').waitFor();
      if (screen === 'phone') await page.keyboard.press('Escape');

      const box = page.locator('textarea').first();
      await box.fill('Dostlarıma Bless yapıyorum');
      const chip = page.locator('.cast-chip');
      await chip.getByText(why).waitFor();
      await shot(page, `chat-${screen}`);
      await box.fill('Kendime Shield of Faith yapıyorum');
      await chip.getByText('Büyü odağı ya da Component Pouch gerekir, üzerinde ikisi de yok.').waitFor();
      const [edge, seen] = await chip.evaluate((element) => [element.getBoundingClientRect().right, element.scrollWidth <= element.clientWidth + 1] as const);
      expect(edge).toBeLessThanOrEqual(options.viewport.width);
      expect(seen).toBe(true);
      expect(await fits(page)).toBe(true);
      await shot(page, `chat-long-${screen}`);
      // The words can still go out without the spell.
      await chip.getByRole('button').click();
      await expect.poll(() => chip.count()).toBe(0);
      expect(await box.inputValue()).toContain('Shield of Faith');
      await box.fill('');

      await table.fight([page]);
      await act(table, 'adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300 });
      await table.myTurn(page);
      const spells = page.locator('.move-tabs').getByRole('tab', { name: /Büyü/ });
      // A mouse left where the tab was would rest on what glides under it.
      await (screen === 'phone' ? spells.tap() : spells.click());
      const tile = page.locator('.move-bar .tile[aria-label^="Bless"]');
      expect(await tile.getAttribute('aria-disabled')).toBe('true');
      await tile.scrollIntoViewIfNeeded();
      if (screen === 'wide') await tile.hover();
      else {
        // Held, as a finger does to read.
        // The tab glides into sight first.
        await page.waitForTimeout(600);
        const { x, y, width, height } = (await tile.boundingBox())!;
        const finger = await page.context().newCDPSession(page);
        await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
        await page.waitForTimeout(600);
      }
      const tip = page.locator('.move-tip');
      await tip.locator('.move-tip-why', { hasText: why }).waitFor();
      await tip.getByText('Bileşenler: V, S, M (en az 5 GP değerinde bir kutsal sembol)').waitFor();
      await shot(page, `fight-${screen}`);
      expect(await fits(page)).toBe(true);
    }, 120_000);
  }

  it('U5, U6: opens without a new page once the component is bought, and the bag says what it is good for', async () => {
    const { table, user, characterId } = await bare();
    await act(table, 'give_items', { character: characterId, items: [{ index: 'orb', count: 1 }, { index: 'holy-water', count: 1 }], gp: 50 });
    const page = await table.look(user, WIDE);
    await page.evaluate(() => Object.assign(window, { samePage: true }));
    await openTab(page, 'Büyüler');
    expect(await spell(page, 'Bless').getAttribute('class')).toContain('spell-lacking');
    await act(table, 'show_wares', { seller: 'Mirza', kind: 'general' });
    await act(table, 'stock_shop', { index: 'amulet', price: 5 });
    await button(page, /Mallara bak/).click();
    const shop = page.locator('dialog.shop');
    await shop.getByPlaceholder('Eşya ara').fill('Amulet');
    await shop.locator('.item-row', { hasText: 'Amulet' }).first().getByRole('button', { name: /Satın al/ }).click();
    await shop.getByRole('button', { name: '5 GP öde' }).click();
    await expect.poll(async () => (await spell(page, 'Bless').getAttribute('class')) ?? '').not.toContain('spell-lacking');
    await page.keyboard.press('Escape');
    const fights = page.locator('#side-panel summary', { hasText: 'Daha çok savaşta' });
    if (!(await spell(page, 'Bless').isVisible())) await fights.click();
    await spell(page, 'Bless').locator('.spell-head').click();
    await spell(page, 'Bless').getByRole('button', { name: 'Mesaja ekle' }).waitFor();
    expect(await page.evaluate(() => 'samePage' in window)).toBe(true);

    await openTab(page, 'Eşyalar');
    const row = (name: string) => page.locator('#side-panel .item-row', { has: page.locator('.item-name', { hasText: name }) }).first();
    expect(await row('Amulet').innerText()).toContain('Büyü odağı');
    // A Wizard's orb and a flask of Holy Water are no focus of a Cleric's.
    expect(await row('Orb').innerText()).not.toContain('Büyü odağı');
    expect(await row('Holy Water').innerText()).not.toContain('Büyü odağı');
    await row('Holy Water').locator('.item-name').click();
    await row('Holy Water').getByText('Şu büyülerin malzemesi: Protection from Evil and Good.').waitFor();
    await row('Amulet').locator('.item-name').click();
    await row('Amulet').getByText('Şu büyülerin malzemesi: Bless.').waitFor();
    await row('Amulet').scrollIntoViewIfNeeded();
    await shot(page, 'bag');
  }, 90_000);

  it('U9: says all of it in English at an English table', async () => {
    const { table, user } = await bare('en');
    const page = await table.look(user, WIDE);
    await openTab(page, 'Spells');
    for (const [name, why] of [['Bless', 'Missing component: Amulet (5 GP).'], ['Shield of Faith', 'It needs a Spellcasting Focus or a Component Pouch, and you carry neither.']] as const) {
      await spell(page, name).locator('.spell-head').click();
      await spell(page, name).getByText(why).waitFor();
      await spell(page, name).getByText(/^Components: V, S, M \(a /).waitFor();
      expect(await spell(page, name).innerText()).not.toMatch(TURKISH);
    }
    await page.locator('textarea').first().fill('I cast Bless on my friends');
    await page.locator('.cast-chip').getByText('Missing component: Amulet (5 GP).').waitFor();
    expect(await page.locator('.cast-chip').innerText()).not.toMatch(TURKISH);
    await shot(page, 'english');
  });
});

describe('with the rule off', () => {
  it('U4: the spell card names the components, and nothing else is new', async () => {
    const table = await seat({ maren: 'Maren' });
    const { user, characterId } = table.players[0]!;
    await act(table, 'take_items', { character: characterId, items: [{ index: 'amulet', count: 1 }] });
    const page = await table.look(user, WIDE);
    await openTab(page, 'Büyüler');
    expect(await page.locator('.spell-lacking').count()).toBe(0);
    await page.locator('#side-panel summary', { hasText: 'Daha çok savaşta' }).click();
    await spell(page, 'Bless').locator('.spell-head').click();
    await spell(page, 'Bless').getByText('Bileşenler: V, S, M (en az 5 GP değerinde bir kutsal sembol)').waitFor();
    await openTab(page, 'Eşyalar');
    await page.locator('#side-panel .item-row').first().waitFor();
    expect(await page.locator('#side-panel').innerText()).not.toContain('Büyü odağı');
  });
});

describe('a new character', () => {
  it('U7: a Cleric who starts with gold alone is warned, and can go on', async () => {
    const table = await seat({ maren: 'Maren' }, { spellComponents: true });
    const page = await table.look(table.players[0]!.user, PHONE);
    await button(page, /Yeni karakter/).click();
    await button(page, 'Sıfırdan oluştur').click();
    const body = page.locator('.cc-body');
    await body.getByRole('button', { name: /^Cleric/ }).first().click();
    await page.locator('.cc-step', { hasText: 'Ad ve eşya' }).first().click();
    const warning = body.getByText(/Bu masada büyüler malzeme ister/);
    await body.getByText('Eşya almadan, yalnız bu parayla başlarsın.').first().waitFor();
    expect(await warning.count()).toBe(0);
    await body.getByText('Eşya almadan, yalnız bu parayla başlarsın.').first().click({ force: true });
    await warning.waitFor();
    await warning.scrollIntoViewIfNeeded();
    await shot(page, 'creation');
    expect(await fits(page)).toBe(true);
    // Only a word of warning: no step is marked as wrong because of it.
    expect(await body.locator('.cc-issue', { hasText: /malzeme|odak/ }).count()).toBe(0);
  });
});

describe('a priced component', () => {
  it('is on the counter with a picture and an English name, and is paid for in full', async () => {
    const { table, user, characterId } = await bare();
    await act(table, 'give_items', { character: characterId, items: [], gp: 400 });
    const page = await table.look(user, WIDE);
    await act(table, 'show_wares', { seller: 'Mirza', kind: 'temple' });
    // At level 1 nobody sells the stone Revivify asks for; the Game Master puts one on the counter.
    await act(table, 'stock_shop', { index: 'diamond-300', price: 300 });
    await button(page, /Mallara bak/).click();
    const shop = page.locator('dialog.shop');
    await shop.getByPlaceholder('Eşya ara').fill('Diamond');
    const row = shop.locator('.item-row', { hasText: 'Diamond (300 GP)' }).first();
    await row.waitFor();
    await shot(page, 'diamond');
    await row.getByRole('button', { name: /Satın al/ }).click();
    await shop.getByRole('button', { name: '300 GP öde' }).click();
    await page.keyboard.press('Escape');
    await openTab(page, 'Eşyalar');
    const bought = page.locator('#side-panel .item-row', { hasText: 'Diamond (300 GP)' }).first();
    await bought.locator('.item-name').click();
    await bought.getByText(/Şu büyülerin malzemesi: .*Revivify/).waitFor();
    await bought.scrollIntoViewIfNeeded();
    await shot(page, 'diamond-bag');
  }, 60_000);
});

describe('the hands in a fight', () => {
  for (const [screen, options] of SCREENS) {
    it(`U8: says what is in them, and lets the player end the turn with one empty (${screen})`, async () => {
      const table = await seat({ maren: 'Maren' }, { spellComponents: true });
      const page = await table.look(table.players[0]!.user, options);
      await table.fight([page]);
      await table.myTurn(page);
      const hands = page.locator('.turn-hands');
      await hands.getByText('Ellerinde: Mace, Shield').waitFor();
      const empty = hands.getByRole('checkbox', { name: 'Tur sonunda bir elim boş kalsın' });
      expect(await empty.isChecked()).toBe(false);
      await hands.getByText('Tur sonunda bir elim boş kalsın').click();
      await expect.poll(() => empty.isChecked()).toBe(true);
      expect(await fits(page)).toBe(true);
      await shot(page, `hands-${screen}`);
      await page.locator('.turn-end').click();
      // Round again: the mace went away with the end of the turn.
      await hands.getByText('Ellerinde: Shield, 1 boş el').waitFor({ timeout: 20_000 });
    });
  }
  for (const [screen, options] of SCREENS) {
    it(`starts a Wizard with a hand kept empty, and says what that gives and costs, on the sheet and in the fight (${screen})`, async () => {
      const table = await seat({ tavi: 'Tavi' }, { spellComponents: true });
      const page = await table.look(table.players[0]!.user, options);
      await openTab(page, 'Karakter');
      const sheet = page.locator('.automatics');
      await sheet.locator('summary').click();
      const choice = sheet.getByRole('combobox', { name: 'Tur sonunda bir elim boş kalsın' });
      expect(await choice.inputValue()).toBe('on');
      await sheet.getByText(/Druid, Sorcerer, Warlock ve Wizard için açık/).scrollIntoViewIfNeeded();
      expect(await fits(page)).toBe(true);
      await shot(page, `hand-sheet-${screen}`);
      await choice.selectOption('off');
      await expect.poll(() => choice.inputValue()).toBe('off');
      if (screen === 'phone') await page.locator('#side-panel').getByRole('button', { name: 'Kapat', exact: true }).click();
      await table.fight([page]);
      await table.myTurn(page);
      const hands = page.locator('.turn-hands');
      await hands.getByText(/^Kapalı: silahın elinde kalır/).waitFor();
      await hands.getByText('Tur sonunda bir elim boş kalsın').click();
      await hands.getByText(/^Açık: Shield gibi/).waitFor();
      expect(await fits(page)).toBe(true);
      await shot(page, `hand-fight-${screen}`);
    });
  }
  it('says nothing of hands at a table without the rule', async () => {
    const table = await seat({ maren: 'Maren' });
    const page = await table.look(table.players[0]!.user, WIDE);
    await table.fight([page]);
    await table.myTurn(page);
    expect(await page.locator('.turn-hands').count()).toBe(0);
  });
});
