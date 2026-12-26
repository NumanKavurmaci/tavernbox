import { seededRng } from '@dnd/rules-engine';
import { loadScenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { mayStillCome } from './ahead.ts';

const table = (id?: string): Game => {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(1), store: new GameStore(save), seedParty: true });
  if (id) game.startScenario(id);
  return game;
};

describe('mayStillCome', () => {
  const scenario = loadScenario('forty-days', 'tr');
  const [clock] = scenario.clocks;

  it('names the next step of each clock and follows it', () => {
    const game = table('forty-days');
    for (const { steps } of scenario.clocks) expect(mayStillCome(game)).toContain(steps[0]);
    expect(mayStillCome(game)).not.toContain(clock!.steps[1]);
    game.advanceClock(clock!.id, 1);
    expect(mayStillCome(game)).toContain(clock!.steps[1]);
    expect(mayStillCome(game)).not.toContain(clock!.steps[0]);
  });

  it('names scenes near the party and none far away', () => {
    const near = mayStillCome(table('forty-days'));
    expect(near).toContain(scenario.encounters.find(({ id }) => id === 'fenerdeki-suru')!.trigger);
    expect(near).not.toContain(scenario.encounters.find(({ id }) => id === 'yoklama')!.trigger);
  });

  it('shows every way to end once something has come true, and none before', () => {
    const game = table('forty-days');
    for (const { when } of scenario.endings) expect(mayStillCome(game)).not.toContain(when);
    game.markFlag(scenario.flags[0]!.id);
    for (const { when } of scenario.endings) expect(mayStillCome(game)).toContain(when);
  });

  it('leaves the players free', () => {
    expect(mayStillCome(table('forty-days'))).toContain('no plan');
  });

  it('says nothing without a scenario or in the arena', () => {
    expect(mayStillCome(table())).toBe('');
    expect(mayStillCome(table('when-the-bell-rings'))).toBe('');
  });
});
