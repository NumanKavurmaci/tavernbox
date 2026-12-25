import { seededRng } from '@dnd/rules-engine';
import { expect, it } from 'vitest';
import { combatView } from './combat-view.ts';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { unsavedParty } from './party-save.ts';
import { GameStore } from './store.ts';

it('tells whose doing a state is and when it ends, and no number the players have to find out', () => {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true });
  game.startCombat({ monsters: [{ monster: 'goblin-warrior' }, { monster: 'ogre' }] });
  const encounter = structuredClone(game['encounter']!);
  const [goblin, ogre] = Object.values(encounter.combatants).filter(({ side }) => side === 'enemy');
  const hero = Object.values(encounter.combatants).find(({ side }) => side === 'party')!;
  goblin!.conditions = [
    { id: 'poisoned', source: 'spell', sourceId: hero.id, until: { at: 'start', of: hero.id, turns: 7 }, save: { ability: 'con', dc: 14 }, concentrationOf: hero.id },
    { id: 'invisible', source: 'hidden', stealth: 19 },
  ];
  hero.effects = [{ id: 'goaded', sourceId: ogre!.id, until: { at: 'start', of: ogre!.id, turns: 1 } }];
  const statesOf = (id: string) => combatView(encounter).combatants.find((one) => one.id === id)!.states;
  expect(statesOf(goblin!.id)).toEqual([{ id: 'poisoned', by: hero.id, until: { at: 'start', of: hero.id, turns: 7 }, concentration: true, save: 'con' }]);
  expect(statesOf(hero.id)).toEqual([{ id: 'goaded', by: ogre!.id, until: { at: 'start', of: ogre!.id, turns: 1 } }]);
  expect(statesOf(ogre!.id)).toBeUndefined();
  // Whoever hides stays hidden: the mark is told, not whose it is.
  ogre!.conditions = [{ id: 'invisible', source: 'hidden', stealth: 19 }];
  expect(statesOf(hero.id) ?? []).toEqual([]);
});

it('says that somebody down is stable, only while they are down and alive, and only of the party', () => {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true });
  game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
  const encounter = structuredClone(game['encounter']!);
  const hero = Object.values(encounter.combatants).find(({ side }) => side === 'party')!;
  const goblin = Object.values(encounter.combatants).find(({ side }) => side === 'enemy')!;
  const told = (id: string) => combatView(encounter).combatants.find((one) => one.id === id)!;
  Object.assign(hero, { hp: 0, stable: false, deathSaves: { successes: 2, failures: 1 } });
  expect(told(hero.id)).toMatchObject({ hp: 0, deathSaves: { successes: 2, failures: 1 } });
  expect(told(hero.id).stable).toBeUndefined();
  hero.stable = true;
  expect(told(hero.id).stable).toBe(true);
  hero.hp = 1;
  expect(told(hero.id).stable).toBeUndefined();
  Object.assign(hero, { hp: 0, dead: true });
  expect(told(hero.id).stable).toBeUndefined();
  Object.assign(goblin, { hp: 0, stable: true });
  expect(told(goblin.id).stable).toBeUndefined();
  expect(told(goblin.id).deathSaves).toBeUndefined();
});
