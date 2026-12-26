import { seededRng } from '@dnd/rules-engine';
import { loadScenario, type Rest, type Scenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, GameError } from './game.ts';
import { unsavedParty } from './party-save.ts';
import { GameStore } from './store.ts';

/** A game in a scenario whose first two places are the only ones to rest in: a Long Rest in the first, a Short Rest in the second once its flag is set. */
function cave(rests: (scenario: Scenario) => Rest[]) {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), seedParty: true });
  game.startScenario('salt-and-seal');
  const scenario = loadScenario('salt-and-seal');
  (game as unknown as { loadedScenario: Scenario }).loadedScenario = { ...scenario, rests: rests(scenario) };
  return { game, places: scenario.locations, flag: scenario.flags[0]!.id };
}

const camps = (scenario: Scenario): Rest[] => [
  { location: scenario.locations[0]!.id, kind: 'long' },
  { location: scenario.locations[1]!.id, kind: 'short', flag: scenario.flags[0]!.id },
];

describe('resting only where the scenario says it is safe', () => {
  it('lets both rests finish in a place for a Long Rest', () => {
    const { game, places } = cave(camps);
    game.moveParty(places[0]!.id);
    expect(() => game.shortRest()).not.toThrow();
    expect(() => game.longRest()).not.toThrow();
  });

  it('refuses a rest anywhere else and names the places that are safe now', () => {
    const { game, places } = cave(camps);
    game.moveParty(places[2]!.id);
    expect(() => game.longRest()).toThrow(GameError);
    expect(() => game.longRest()).toThrow(`No Long Rest can finish in ${places[2]!.name}`);
    expect(() => game.longRest()).toThrow(`Safe for a Long Rest now: ${places[0]!.name} (${places[0]!.id}).`);
    // The second camp is not safe before its flag.
    expect(() => game.shortRest()).toThrow(`Safe for a Short Rest now: ${places[0]!.name} (${places[0]!.id}).`);
  });

  it('opens a place when its flag is set, for the rest it is good for', () => {
    const { game, places, flag } = cave(camps);
    game.moveParty(places[1]!.id);
    expect(() => game.shortRest()).toThrow('No Short Rest can finish');
    game.markFlag(flag);
    expect(() => game.shortRest()).not.toThrow();
    expect(() => game.longRest()).toThrow('A Short Rest can finish here.');
  });

  it('says so when no place is safe yet', () => {
    const { game } = cave((scenario) => [{ location: scenario.locations[1]!.id, kind: 'long', flag: scenario.flags[0]!.id }]);
    expect(() => game.longRest()).toThrow('No place is safe for a Long Rest yet.');
  });

  it('lets a party with nobody on their feet come to where it lies', () => {
    const { game, places } = cave(camps);
    game.moveParty(places[2]!.id);
    for (const character of game.party) game.damage(character.id, character.hp, 'a cave-in');
    expect(game.party.map((character) => [character.hp, character.dead ?? false])).toEqual(Array(4).fill([0, false]));
    expect(() => game.shortRest()).not.toThrow();
  });

  it('leaves the choice to the GM in a scenario that names no resting places, and outside a scenario', () => {
    const { game, places } = cave(() => []);
    game.moveParty(places[2]!.id);
    expect(() => game.longRest()).not.toThrow();
    game.startScenario(null);
    expect(() => game.longRest(16 * 60)).not.toThrow();
  });
});
