import { describe, expect, it } from 'vitest';
import { PHONE, fits, stage } from './table.ts';

/** Leaving a party and being taken out of one, from the lobby; see `vitest.browser.config.ts` for how to run these. */

const { seat, shot } = stage();

describe('the players of a party', () => {
  it('can leave it, and a table they still have open closes without bringing them back', async () => {
    const table = await seat({ lira: 'Lira' });
    const ada = table.players[0]!.user;
    const open = await table.look(ada);
    const lobby = await table.look(ada, PHONE, '/');
    await lobby.getByRole('button', { name: 'Partiden ayrıl' }).click();
    expect(await fits(lobby)).toBe(true);
    await shot(lobby, 'leaving-phone');
    await lobby.getByRole('button', { name: 'Evet, ayrıl' }).click();
    await lobby.getByText('Henüz bir partide değilsin.').waitFor();
    await lobby.getByText('bir partide değil', { exact: false }).last().waitFor();
    await open.getByText('Bu masadan ayrıldın. Karakterin seninle gelir.').waitFor();
    await open.waitForTimeout(500);
    expect((await ada.call<{ parties: unknown[] }>('GET', '/api/me')).parties).toEqual([]);
  });

  it('choose what becomes of the character where the table asks', async () => {
    const table = await seat({ lira: 'Lira' }, { leavers: 'ask' });
    const ada = table.players[0]!.user;
    const lobby = await table.look(ada, PHONE, '/');
    await lobby.getByRole('button', { name: 'Partiden ayrıl' }).click();
    expect(await fits(lobby)).toBe(true);
    await shot(lobby, 'leaving-asked');
    await lobby.getByRole('button', { name: 'Ayrıl, karakterim masada kalsın' }).click();
    await lobby.getByText('Henüz bir partide değilsin.').waitFor();
    expect((await ada.call<{ characters: unknown[] }>('GET', '/api/me')).characters).toEqual([]);
    expect((await table.gm.call<{ parties: Array<{ characters: unknown[] }> }>('GET', '/api/me')).parties[0]!.characters).toHaveLength(1);
  });

  it('are taken out by the founder, and let in again', async () => {
    const table = await seat({ lira: 'Lira' });
    const ada = table.players[0]!.user;
    const open = await table.look(ada, PHONE);
    const lobby = await table.look(table.gm, {}, '/');
    await lobby.getByRole('button', { name: 'Oyuncular', exact: true }).click();
    await lobby.getByRole('button', { name: 'Ada adlı oyuncuyu çıkar' }).click();
    await shot(lobby, 'removing');
    await lobby.getByRole('button', { name: 'Evet, çıkar' }).click();
    await open.getByText('Partiyi kuran seni bu masadan çıkardı. Karakterin sende kalır.').waitFor();
    await lobby.getByText('çıkarıldı').waitFor();
    await shot(lobby, 'removed');

    // The link alone does not bring them back.
    await open.goto(`${new URL('/', open.url()).origin}/games/deneme-masasi`);
    await open.getByText('Partiyi kuran seni bu masadan çıkardı. Geri dönmek için ona yaz.').waitFor();
    await lobby.getByRole('button', { name: 'Ada yeniden katılabilsin' }).click();
    await lobby.getByText('çıkarıldı').waitFor({ state: 'detached' });
    await open.reload();
    await open.getByText('Partiyi kuran seni').waitFor({ state: 'detached' });
    await expect.poll(async () => (await ada.call<{ parties: unknown[] }>('GET', '/api/me')).parties.length).toBe(1);
  });
});
