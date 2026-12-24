import { seededRng } from '@dnd/rules-engine';
import type { WebSocket } from 'ws';
import { expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, move, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/** A player who wants to be asked before Shield is cast, at a table that leaves no die to its players. */
function seated() {
  for (let seed = 1; seed < 60; seed += 1) {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(seed), store: new GameStore(save), rules: { playerRolls: [] } });
    const gm = async () => ({ narration: 'Bitti.', suggestions: [], durationMs: 0, costUsd: 0 }) as never;
    const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, gm, 60_000, 60_000);
    const tavi = game.createCharacter(SAMPLE_BUILDS.tavi, ada.id).id;
    const maren = game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
    const seats = { ada: new Seat(), bora: new Seat() };
    hub.connect(seats.ada as unknown as WebSocket, ada, tavi);
    hub.connect(seats.bora as unknown as WebSocket, bora, maren);
    seats.ada.say({ type: 'settings', characterId: tavi, settings: { ask: { autoShield: true } } });
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 3 }] });
    for (let steps = 0; game.inCombat && !game.rollRequest() && steps < 60; steps += 1) game.command(move(game));
    if (game.rollRequest()) return { game, tavi, ...seats, slots: () => game.character(tavi).slotsUsed };
  }
  throw new Error('No seed asked about Shield');
}

it('asks the player, keeps the price from the others, and takes no for an answer', () => {
  const { game, tavi, ada: mine, bora: theirs } = seated();
  const asked = mine.last('roll_request')!.request!;
  expect(asked).toMatchObject({ kind: 'reaction', characterId: tavi, reaction: { id: 'autoShield', when: 'hit', slot: 1 } });
  const seen = theirs.last('roll_request')!.request!;
  expect(seen.reaction).toMatchObject({ id: 'autoShield', when: 'hit' });
  expect(seen.reaction).not.toHaveProperty('slot');
  theirs.say({ type: 'answer_roll', characterId: tavi, accept: true });
  expect(game.rollRequest(), 'only its player answers').not.toBeNull();

  const hp = game.combatView()!.combatants.find((c) => c.id === tavi)!.hp!;
  mine.say({ type: 'answer_roll', characterId: tavi, accept: false });
  expect(game.combatView()?.combatants.find((c) => c.id === tavi)?.hp ?? 0).toBeLessThan(hp);
});

it('uses it when the player does not answer in time', () => {
  const { game, tavi } = seated();
  const hp = game.combatView()!.combatants.find((c) => c.id === tavi)!.hp!;
  const before = game.log.recent(500).length;
  game.settleRoll();
  const told = game.log.recent(500).slice(before).flatMap((event) => (event.type === 'combat' ? event.events : []));
  expect(JSON.stringify(told)).toContain('shield');
  expect(hp).toBeGreaterThan(0);
});
