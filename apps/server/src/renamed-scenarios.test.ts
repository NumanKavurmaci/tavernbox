import { expect, it } from 'vitest';
import { openDatabase } from './db.ts';
import { loadParty } from './party-save.ts';

it('goes on with a game saved when the scenarios had Turkish ids', async () => {
  const db = await openDatabase(':memory:');
  const at = '2026-12-26T12:00:00.000Z';
  const played = { flags: [], clocks: {}, rewards: [], chronicle: [], met: [] };
  const state = {
    scenario: { id: 'kul-ocagi', locationId: 'x', ...played },
    fought: ['kul-ocagi:a', 'sonen-fener:b'],
    won: ['kul-ocagi:a'],
    fighting: 'zil-calinca:c',
    teams: { 'zil-calinca:c': 2 },
    shelved: { 'sonen-fener': { state: { id: 'sonen-fener', locationId: 'y', ...played }, shops: {}, run: 0, story: [], adventure: null, locationName: 'Y', leftAt: at } },
    time: 480,
  };
  await db.batch([
    { sql: 'INSERT INTO parties (id, name, slug, signup_code, created_at) VALUES (?, ?, ?, ?, ?)', params: ['p', 'P', 'p', '1234', at] },
    ...Object.entries(state).map(([key, value]) => ({ sql: 'INSERT INTO party_state (party_id, key, value) VALUES (?, ?, ?)', params: ['p', key, JSON.stringify(value)] })),
  ]);
  const save = await loadParty(db, 'p');
  expect(save.loaded.state).toMatchObject({
    scenario: { id: 'ash-forge', locationId: 'x' },
    fought: ['ash-forge:a', 'dying-light:b'],
    won: ['ash-forge:a'],
    fighting: 'when-the-bell-rings:c',
    teams: { 'when-the-bell-rings:c': 2 },
    shelved: { 'dying-light': { state: { id: 'dying-light' }, locationName: 'Y' } },
    time: 480,
  });
  await db.close();
});
