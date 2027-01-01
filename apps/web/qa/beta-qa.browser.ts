import type { Locator } from 'playwright';
import { expect, it } from 'vitest';
import { PHONE, stage } from './table.ts';

/** What playing the beta (January 2027) found wrong on the screens; see `vitest.browser.config.ts` for how to run these. */

const { seat } = stage();

for (const [screen, options] of [['wide', { viewport: { width: 1400, height: 950 } }], ['phone', PHONE]] as const) {
  it(`the distance to a target leaves its name readable, on the last row too (${screen})`, async () => {
    const table = await seat({ lira: 'Lira' });
    const page = await table.look(table.players[0]!.user, options);
    await table.fight([page], 'rat');
    const last = await page.locator('svg.map').evaluate((map) => (map as SVGSVGElement).viewBox.baseVal.height / 50 - 1);
    await table.act('adjust_combatant', { combatant: table.players[0]!.characterId, x: 4, y: last, temp_hp: 300 });
    await table.act('adjust_combatant', { combatant: 'rat-1', hp_max: 300, hp: 300, x: 5, y: last });
    await table.myTurn(page);
    await page.locator('.turn .tile').first().click();
    const feet = page.locator('[data-id="rat-1"] .map-feet rect');
    await feet.waitFor();
    const name = page.locator('[data-id="rat-1"] .map-name');
    await page.locator('.map-frame').evaluate((frame) => frame.scrollTo(frame.scrollLeft, frame.scrollHeight));
    await page.waitForTimeout(200);
    // Not by `boundingBox`, which WebKit answers wrongly for a text within an SVG.
    const box = (locator: Locator) => locator.evaluate((element) => element.getBoundingClientRect().toJSON() as DOMRect);
    const [pill, text, map] = [await box(feet), await box(name), await box(page.locator('.map-frame'))];
    expect(pill.y + pill.height).toBeLessThanOrEqual(text.y + text.height * 0.3);
    expect(text.y + text.height).toBeLessThanOrEqual(map.y + map.height + 1);
  });
}

it('the four vitals of a character stand in one row or two and two', async () => {
  const table = await seat({ lira: 'Lira' });
  for (const options of [{ viewport: { width: 1400, height: 950 } }, { viewport: { width: 1900, height: 1000 } }]) {
    const page = await table.look(table.players[0]!.user, options);
    const vitals = page.locator('.sheet-vitals').first();
    await vitals.waitFor();
    expect([2, 4]).toContain(await vitals.evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(' ').length));
  }
});
