import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { button, fits, PHONE, stage, type Table } from './table.ts';

/** A fight at a table whose Game Master plays the enemies, and the columns of the screen beside it; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();
const WIDE = { viewport: { width: 1920, height: 1000 } };

/** Lira against one monster, on the monster's turn. */
const duel = async (monster: string, view = WIDE): Promise<{ table: Table; gm: Page; player: Page; lira: string }> => {
  const table = await seat({ lira: 'Lira' }, { enemies: 'gm' });
  const [gm, player] = [await table.look(table.gm, view), await table.look(table.players[0]!.user)];
  await player.locator('#side-panel').waitFor();
  await table.fight([player], monster);
  const mine = gm.getByText(new RegExp(`^Sıra sende: `)).first();
  // Whoever is first: the player passes until the monster is up.
  for (let tries = 0; tries < 80 && !(await mine.isVisible()); tries += 1) {
    await player.getByRole('button', { name: 'Turu bitir' }).first().click({ timeout: 200 }).catch(() => {});
    await gm.waitForTimeout(150);
  }
  await gm.locator('.move-bar .tile').first().waitFor();
  return { table, gm, player, lira: table.players[0]!.characterId };
};
const tile = (page: Page, name: string) => page.locator(`.move-bar .tile[aria-label^="${name}"]`);
const token = (page: Page, id: string) => page.locator(`.map-token[role="button"][data-id="${id}"]`);

describe('a monster the GM plays', () => {
  it('strikes with its Multiattack from the bar, and the GM can take the move back', async () => {
    const { table, gm, player, lira } = await duel('brown-bear');
    // Beside its victim, so that every claw reaches, and a victim that stays on its feet.
    for (const [x, y] of [[4, 6], [3, 7], [3, 4], [1, 6]]) if ((await table.act('adjust_combatant', { combatant: 'brown-bear-1', x, y })).ok) break;
    await table.act('adjust_combatant', { combatant: lira, temp_hp: 100 });
    await tile(gm, 'Multiattack').click();
    await token(gm, lira).click();
    await gm.getByText('Seçmediğin saldırılar son hedefe gider.').waitFor();
    await token(gm, lira).click();
    await shot(gm, 'gm-multiattack');
    await button(gm, /^Saldır$/).click();
    await player.locator('.fight-lines', { hasText: /Brown Bear.*(Bite|Claw)/s }).first().waitFor();
    // The Action is spent, and the bar says so.
    const spent = (is: 'true' | 'false') => expect.poll(() => tile(gm, 'Multiattack').getAttribute('aria-disabled'), { timeout: 20_000 }).toBe(is);
    await spent('true');
    await button(gm, 'Son hamleyi geri al').click();
    await spent('false');
  });

  it('casts an area spell where the GM aims it, and the players see it', async () => {
    const { gm, player, lira } = await duel('mage');
    await gm.locator('.move-tabs').getByRole('tab', { name: /Büyü/ }).click();
    await tile(gm, 'Fireball').click();
    const { x, y, width, height } = (await token(gm, lira).boundingBox())!;
    await gm.mouse.click(x + width / 2, y + height / 3);
    await shot(gm, 'gm-mage-aimed');
    await button(gm, 'Büyüyü onayla').click();
    // The victim's player rolls the save, and sees what it is against.
    await player.getByText('Mage · Fireball').waitFor();
    await player.locator('.roll-button').click();
    await player.locator('.fight-lines', { hasText: /Fireball/ }).last().waitFor({ timeout: 20_000 });
  });

  it('is left to the game for a turn, when the GM would rather not', async () => {
    const { gm, player } = await duel('wolf');
    await button(gm, 'Bu turu oyun oynasın').click();
    await player.getByText(/^Sıra sende/).first().waitFor({ state: 'attached', timeout: 20_000 });
  });

  it('changes sides by the form, with what is rare folded away', async () => {
    const { gm } = await duel('wolf');
    await gm.locator('.gm-fight tr', { hasText: 'Wolf' }).getByRole('button', { name: 'Düzelt' }).click();
    const form = gm.locator('form.gm-form');
    await form.getByText('Kimin yanında').waitFor();
    // Hit Point maximum and the like wait until they are asked for.
    expect(await form.getByText('En yüksek Sağlık Puanı').isVisible()).toBe(false);
    await shot(gm, 'gm-adjust');
    await form.getByText('Gelişmiş').click();
    await form.getByText('En yüksek Sağlık Puanı').waitFor();
    expect(await gm.locator('.gm-quick').isVisible()).toBe(false);
  });
});

describe('the columns of a fight', () => {
  const widths = async (page: Page) => {
    const [map, desk, story] = await Promise.all(['.map-frame', '.gm-desk', '.bt-right'].map((part) => page.locator(part).boundingBox()));
    return { map: map!, desk: desk!, story };
  };

  it('keep the width they were given, on the next visit too, and get their own back with a double click', async () => {
    const { gm } = await duel('wolf');
    const own = (await widths(gm)).desk.width;
    const grip = gm.locator('.gm-desk > .resizer');
    await grip.focus();
    for (let presses = 0; presses < 4; presses += 1) await gm.keyboard.press('ArrowLeft');
    const wider = (await widths(gm)).desk.width;
    expect(wider).toBeGreaterThan(own + 40);
    await gm.reload();
    await gm.locator('.gm-desk').waitFor();
    if (!(await gm.locator('.gm-desk').isVisible())) await button(gm, 'GM ekranı').click();
    await expect.poll(async () => Math.round((await widths(gm)).desk.width)).toBe(Math.round(wider));
    await gm.locator('.gm-desk > .resizer').dblclick();
    await expect.poll(async () => Math.round((await widths(gm)).desk.width)).toBe(Math.round(own));
  });

  it('leave the map room however far they are pulled, at every size of window', async () => {
    const { gm } = await duel('wolf');
    const grip = gm.locator('.gm-desk > .resizer');
    await grip.focus();
    for (let presses = 0; presses < 40; presses += 1) await gm.keyboard.press('ArrowLeft');
    for (const [width, height] of [[1920, 1000], [1536, 864], [1366, 768], [1280, 720]] as const) {
      await gm.setViewportSize({ width, height });
      await gm.waitForTimeout(150);
      const { map, desk } = await widths(gm);
      await shot(gm, `columns-${width}`);
      expect(await fits(gm), `${width}`).toBe(true);
      expect(map.width, `the map at ${width}`).toBeGreaterThan(300);
      expect(desk.x + desk.width, `the desk at ${width}`).toBeLessThanOrEqual(width + 1);
      expect(map.x + map.width, `side by side at ${width}`).toBeLessThanOrEqual(desk.x + 1);
    }
  });

  it('are not there on a phone, where the desk lies over the map', async () => {
    const { gm } = await duel('wolf', PHONE as never);
    expect(await fits(gm)).toBe(true);
    await shot(gm, 'gm-fight-phone');
    const grips = gm.locator('.resizer');
    for (let index = 0; index < (await grips.count()); index += 1) expect(await grips.nth(index).isVisible()).toBe(false);
  });
});
