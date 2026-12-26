import { seededRng } from '@dnd/rules-engine';
import { loadScenario } from '@dnd/scenarios';
import { expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { unsavedParty } from './party-save.ts';
import { GameStore } from './store.ts';

it('tells what the people of the scenario look like, and leaves everybody else to their kind', () => {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true });
  game.startScenario('forty-days');
  game.startCombat({ monsters: [{ monster: 'goblin-boss', name: 'Zırıl' }, { monster: 'goblin-warrior', count: 2 }] });
  const enemies = game.combatView()!.combatants.filter(({ side }) => side === 'enemy');
  const { appearance } = loadScenario('forty-days').npcs.find(({ name }) => name === 'Zırıl')!;
  expect(enemies.map(({ look }) => look).sort()).toEqual([appearance, undefined, undefined]);
  expect(game.combatView()!.combatants.filter(({ side, look }) => side === 'party' && look)).toEqual([]);
});
