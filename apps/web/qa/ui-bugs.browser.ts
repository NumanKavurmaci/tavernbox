import type { Locator, Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { paste, PHONE, PHONE_ACROSS, stage } from './table.ts';

/**
 * What the game of three AI players and an AI in the Game Master's seat (25 December 2026) found wrong on the
 * screens, in a real browser against a real server. All of it stays right since; see
 * `vitest.browser.config.ts` for how to run these.
 */

const { seat, shot } = stage();

/** Whether the middle of it is on the screen with nothing in front. */
const reachable = (locator: Locator): Promise<boolean> =>
  locator.first().evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const at = document.elementFromPoint(left + width / 2, top + height / 2);
    return at !== null && element.contains(at);
  });

/** The contrast of a text with the plain colour behind it, as WCAG counts it: 4.5 is the least for small text. */
const contrast = (locator: Locator): Promise<number> =>
  locator.first().evaluate((element) => {
    const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    // Drawn over what is behind, layer by layer, so that see-through colours count as they look.
    const layers = [getComputedStyle(element).color];
    for (let at: Element | null = element; at; at = at.parentElement) {
      const { backgroundImage, backgroundColor } = getComputedStyle(at);
      // Of a gradient, the colour it begins with.
      layers.push(...(/(?:rgba?|oklab|color)\([^()]*\)/.exec(backgroundImage) ?? []), backgroundColor);
    }
    const paint = (colours: string[]) => {
      canvas.clearRect(0, 0, 1, 1);
      for (const colour of [...colours].reverse()) {
        canvas.fillStyle = colour;
        canvas.fillRect(0, 0, 1, 1);
      }
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const [light, dark] = [paint(layers), paint(layers.slice(1))].sort((a, b) => b - a);
    return (light! + 0.05) / (dark! + 0.05);
  });

const tab = (page: Page, name: string) => page.getByRole('tab', { name }).or(page.getByRole('button', { name, exact: true })).first();

describe('a fight on a phone', () => {
  const onPhone = async (view: typeof PHONE) => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, view);
    await table.fight([page]);
    await table.myTurn(page);
    return page;
  };

  it('the attacks stay within reach for as long as "Turu bitir" does', async () => {
    const page = await onPhone(PHONE);
    expect(await reachable(page.locator('.turn button'))).toBe(true);
    await page.locator('.layout').evaluate((layout) => layout.scrollTo(0, 600));
    await page.waitForTimeout(300);
    expect(await reachable(page.locator('.turn-end'))).toBe(true);
    const buttons = await page.locator('.turn button:not(.turn-end):not(.turn-end *)').all();
    expect((await Promise.all(buttons.map(reachable))).some(Boolean)).toBe(true);
  });

  it('the map and what is being aimed are in sight together', async () => {
    const page = await onPhone(PHONE);
    await page.locator('.turn .tile').first().click();
    await page.locator('.turn-cancel').waitFor();
    await page.waitForTimeout(300);
    expect(await reachable(page.locator('.map-frame'))).toBe(true);
    expect(await reachable(page.locator('.turn-target'))).toBe(true);
  });

  it('held sideways, it shows the map and the attacks together', async () => {
    const page = await onPhone(PHONE_ACROSS);
    const seen = await page.locator('.map-frame').evaluate((map) => {
      const { top, bottom } = map.getBoundingClientRect();
      return Math.min(bottom, window.innerHeight) - Math.max(top, 0);
    });
    const buttons = await page.locator('.turn button:not(.turn-end):not(.turn-end *)').all();
    expect({ halfTheHeight: seen >= 195, attacks: (await Promise.all(buttons.map(reachable))).some(Boolean) }).toEqual({ halfTheHeight: true, attacks: true });
  });
});

describe('a fight on a computer', () => {
  it('long names in the order of the fight are not broken in the middle of a word', async () => {
    const table = await seat({ lira: 'Pıtır Balyalanoğulları', maren: 'Vızvız Çarkçıoğulları' });
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await table.fight(pages);
    const page = pages[0]!;
    await page.locator('.map-frame').waitFor();
    await page.waitForTimeout(500);
    // Every word of a name that stands on more than one line, also in a font as wide as some computers have.
    const broken = () => page.evaluate(() => {
      const words: string[] = [];
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = texts.nextNode(); node; node = texts.nextNode()) {
        for (const { 0: word, index } of (node.nodeValue ?? '').matchAll(/Balyalanoğulları|Çarkçıoğulları/g)) {
          const range = document.createRange();
          range.setStart(node, index);
          range.setEnd(node, index + word.length);
          if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) words.push(word);
        }
      }
      return words;
    });
    expect(await broken()).toEqual([]);
    await page.evaluate(() => document.documentElement.style.setProperty('--ui', "'DejaVu Sans', Verdana"));
    await page.waitForTimeout(300);
    await shot(page, 'long-names');
    expect(await broken()).toEqual([]);
  });

  it('"Buraya yürü" can be read on its button', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await table.fight([page]);
    await table.myTurn(page);
    await page.locator('.map-step').nth(5).click({ force: true });
    const walk = page.getByRole('button', { name: /Buraya yürü/ });
    await walk.waitFor();
    const label = walk.locator('.turn-name');
    expect(await contrast(label)).toBeGreaterThanOrEqual(4.5);
  });

  it('the names of creatures side by side do not lie over one another on the map', async () => {
    const table = await seat({ lira: 'Pıtır Balyalanoğlu', maren: 'Vızvız Çarkçıoğlu' });
    const pages = [await table.look(table.players[0]!.user), await table.look(table.players[1]!.user)];
    await table.fight(pages);
    const [one, other] = table.players.map(({ characterId }) => characterId);
    // Side by side on open ground.
    expect(await table.act('adjust_combatant', { combatant: one, x: 5, y: 9 })).toMatchObject({ ok: true });
    expect(await table.act('adjust_combatant', { combatant: other, x: 6, y: 9 })).toMatchObject({ ok: true });
    await pages[0]!.getByRole('button', { name: 'Atla' }).click({ timeout: 2000 }).catch(() => {});
    await pages[0]!.waitForTimeout(3000);
    const boxes = await pages[0]!.locator('.map-name').evaluateAll((names) => names.map((name) => ({ text: name.textContent, box: name.getBoundingClientRect().toJSON() as DOMRect })));
    expect(boxes.length).toBeGreaterThan(1);
    const covered = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.box.left < b.box.right - 2 && b.box.left < a.box.right - 2 && a.box.top < b.box.bottom - 2 && b.box.top < a.box.bottom - 2).map((b) => `${a.text} / ${b.text}`));
    expect(covered).toEqual([]);
  });

  it('a spell that is concentrated on shows by the name of its caster', async () => {
    const table = await seat({ maren: 'Maren' });
    const page = await table.look(table.players[0]!.user);
    await table.fight([page]);
    await table.myTurn(page);
    const { user, characterId } = table.players[0]!;
    const seated = await user.sit(`${table.base.replace('http', 'ws')}/ws`, table.partyId, characterId);
    seated.send({ type: 'command', command: { type: 'cast', actorId: characterId, spell: 'bless', slotLevel: 1, targets: [characterId] } });
    let cast = await seated.until('combat');
    while (!cast.combat?.combatants.some((one) => one.concentration === 'bless')) cast = await seated.until('combat');
    await page.waitForTimeout(1500);
    const text = await page.locator('body').innerText();
    expect(text).toMatch(/Konsantrasyon|Concentration/);
  });
});

describe("the Game Master's screen", () => {
  it('a box to tick stands right beside its words', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.gm);
    await tab(page, 'İşlemler').click();
    await page.getByRole('button', { name: 'Savaş başlat' }).first().click();
    const box = page.locator('.gm-desk input[type=checkbox], .gm-form input[type=checkbox]').first();
    await box.waitFor();
    // The box is drawn in the middle of an input as wide as a text field.
    const width = await box.evaluate((input) => input.getBoundingClientRect().width);
    expect(width).toBeLessThan(32);
  });

  it('closes with Escape in a fight', async () => {
    const table = await seat({ lira: 'Lira' });
    const player = await table.look(table.players[0]!.user);
    const page = await table.look(table.gm);
    await table.fight([player]);
    await page.locator('.map-frame').waitFor();
    const close = page.locator('.gm-desk').getByRole('button', { name: 'Kapat', exact: true });
    if (!(await close.isVisible())) await page.getByRole('button', { name: /GM/ }).first().click();
    await close.waitFor();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    expect(await close.isVisible()).toBe(false);
  });
});

describe('beside the story', () => {
  it('a die that waits lies over the picture the GM shows', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#action').waitFor();
    void table.act('ability_check', { character: table.players[0]!.characterId, ability: 'str', dc: 10, reason: 'kapı' }).catch(() => {});
    const die = page.locator('.roll-button');
    await die.waitFor();
    expect(await reachable(die)).toBe(true);
    table.desk.send({ type: 'gm_show', picture: { scene: 'village-square' } });
    await page.locator('.gm-shown').waitFor();
    expect(await reachable(die)).toBe(true);
  });

  it('says that a message was too long and what was cut from it', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#action').click();
    await paste(page, 'Uzun bir hikâye anlatıyorum. '.repeat(320));
    await page.waitForTimeout(400);
    expect((await page.locator('#action').inputValue()).length).toBe(1000);
    const text = await page.locator('body').innerText();
    expect(text).toMatch(/kesildi|sığmadı|çok uzun/i);
  });

  it('the sum of a roll can be read in the day theme', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.evaluate(() => (document.documentElement.dataset.theme = 'day'));
    await tab(page, 'Zarlar').click();
    await page.locator('#dice-expression').fill('3d6+2');
    await page.locator('.dice-form button[type=submit]').click();
    const sum = page.locator('.dice-tray .tally-sum, .dice-tray strong');
    await sum.first().waitFor();
    await page.waitForTimeout(2500);
    expect(await contrast(sum)).toBeGreaterThanOrEqual(4.5);
  });

  it('a lost connection shows at once', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.getByText('Bağlı', { exact: true }).waitFor();
    await page.context().setOffline(true);
    // Not a look at the end of a wait: WebKit still lets a new WebSocket through, and the page is back in a second.
    await page.getByText('Bağlı', { exact: true }).waitFor({ state: 'hidden', timeout: 2000 });
  });
});

describe('a shop', () => {
  const shopping = async (potions: number, harm = 0) => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#action').waitFor();
    await table.act('give_items', { character: table.players[0]!.characterId, gp: 500, ...(potions ? { items: [{ index: 'potion-of-healing', count: potions }, { index: 'torch', count: 2 }, { index: 'rope', count: 1 }] } : {}) });
    if (harm) await table.act('deal_damage', { character: table.players[0]!.characterId, amount: harm, reason: 'düşme' });
    expect(await table.act('show_wares', { seller: 'Zümrüt', kind: 'general' })).toMatchObject({ ok: true });
    await page.locator('.shop-button').waitFor();
    return page;
  };

  it('buying the ware at the bottom of the list brings its price and "Vazgeç" into view', async () => {
    const page = await shopping(0);
    await page.locator('.shop-button').click();
    const shelves = page.locator('.shop-shelves');
    await shelves.waitFor();
    await page.locator('.shop-shelf > summary').first().click();
    await page.locator('.shop-shelf > summary').nth(1).click();
    await page.waitForTimeout(300);
    // The last ware that is still in view with its button.
    const buys = await shelves.getByRole('button', { name: /Satın al/ }).all();
    const { bottom } = await shelves.evaluate((element) => ({ bottom: element.getBoundingClientRect().bottom }));
    let lowest = buys[0]!;
    for (const buy of buys) {
      const box = await buy.boundingBox();
      if (box && box.y + box.height <= bottom - 1) lowest = buy;
    }
    await lowest.click();
    const back = shelves.getByRole('button', { name: 'Vazgeç' });
    await back.waitFor({ state: 'attached' });
    await page.waitForTimeout(400);
    expect(await reachable(back)).toBe(true);
  });

  it('a row of the pack beside an open shop stands still under the pointer', async () => {
    // Hurt, so that the potion can be drunk: "Kullan" and "Sat" stand in one row then, or in two.
    const page = await shopping(2, 5);
    await tab(page, 'Eşyalar').click();
    const row = page.locator('.item-row', { hasText: 'Potion of Healing' }).first();
    await row.waitFor();
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const height = () => row.evaluate((element) => Math.round(element.getBoundingClientRect().height));
    await page.mouse.move(5, 5);
    const heights = new Set([await height()]);
    // Under the pointer the name gives up its width, the row closes up or breaks in two, and the name is gone from
    // under the pointer again: so it goes back and forth. Not `hover()`: that waits for the row to stand still.
    const name = (await row.locator('.item-name').boundingBox())!;
    await page.mouse.move(name.x + 40, name.y + name.height / 2);
    for (let look = 0; look < 30; look += 1) heights.add(await height());
    expect([...heights]).toHaveLength(1);
  });
});

describe('spells between fights', () => {
  it('ask for their target and form, show on the sheet, and are at work when a fight begins', async () => {
    const table = await seat({ maren: 'Maren', lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await tab(page, 'Büyüler').click();
    await page.locator('.spell-head', { hasText: 'Shield of Faith' }).click();
    await page.locator('.spell-who').getByRole('button', { name: /Lira/ }).click();
    await page.getByRole('button', { name: 'Mesaja ekle' }).click();
    await page.locator('#action').fill('Lira’yı koruyorum.');
    await page.getByRole('button', { name: 'Gönder', exact: true }).click();
    await tab(page, 'Karakter').click();
    await page.getByText('Süren etkiler').waitFor();
    expect(await page.locator('.side').innerText()).toMatch(/Shield of Faith[^]*Hedef: Lira · Konsantrasyon/);
    await table.fight([page, await table.look(table.players[1]!.user)]);
    await page.getByText('Konsantrasyon: Shield of Faith').first().waitFor();
  });
});

describe('when a fight breaks out', () => {
  it('the pack that was open for selling does not lie over the map', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.locator('#action').waitFor();
    await table.act('show_wares', { seller: 'Zümrüt', kind: 'general' });
    await page.locator('.shop-button').click();
    await page.getByRole('button', { name: 'Eşyalarını sat' }).click();
    await table.fight([page]);
    await table.myTurn(page);
    const map = (await page.locator('.map-frame').boundingBox())!;
    // Right of the middle of the map.
    const free = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.map-frame') !== null, [map.x + map.width - 12, map.y + map.height / 2]);
    expect(free).toBe(true);
  });
});

describe('without a table', () => {
  it('the practice fight says why it asks to sign in', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(null, {}, '/');
    await page.getByText('Kayıt ol').first().waitFor();
    const plain = await page.locator('body').innerText();
    await page.goto(`${table.base}/?mock=savas`);
    await page.getByText('Kayıt ol').first().waitFor();
    // A word about it: not just the same page.
    expect(await page.locator('body').innerText()).not.toBe(plain);
  });

  it('a character without a name has no tick at "Ad ve eşya"', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user);
    await page.getByRole('button', { name: /Yeni karakter/ }).first().click();
    await page.getByRole('button', { name: 'Sıfırdan oluştur' }).click();
    const step = page.locator('.cc-step', { hasText: 'Ad ve eşya' });
    await step.click();
    await page.locator('.cc-step').first().click();
    await page.waitForTimeout(300);
    expect(await step.innerText()).not.toContain('✓');
  });
});

describe('pictures and words', () => {
  it('has a picture of its own for every button of the top bar on a phone', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.gm, PHONE);
    await page.locator('.topbar').getByTitle('Davet linki').waitFor();
    const pictures = await page.locator('.topbar .player-name .icon path').evaluateAll((all) => all.map((path) => path.getAttribute('d')));
    expect(pictures.length).toBeGreaterThan(2);
    expect(new Set(pictures).size).toBe(pictures.length);
    await shot(page, 'topbar-phone');
  });

  it('calls the parts of the guide what their pages call them', async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(null, {}, '/guide');
    for (const name of ['Sınıflar', 'Irklar', 'Geçmişler', 'Marifetler', 'Büyüler', 'Eşyalar', 'Canavarlar', 'Kurallar']) {
      await page.locator('nav').getByRole('link', { name, exact: true }).first().click();
      await page.getByRole('heading', { level: 1, name, exact: true }).waitFor();
    }
    await shot(page, 'guide-nav');
  });
});
