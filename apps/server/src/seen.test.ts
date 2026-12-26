import { seededRng } from '@dnd/rules-engine';
import { OWN_EYES_ONLY } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game } from './game.ts';
import { buildSystemPrompt } from './gm/prompt.ts';
import { buildGmTools } from './gm/tools.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { hero } from './rules/helpers.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/**
 * What a character has left to spend is its own player's to know: spell
 * slots, the uses of class features, a Diviner's Portent dice. The others at
 * the table hear it from that player, not from the game.
 */

function seated() {
  const save = unsavedParty();
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store: new GameStore(save) });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, async () => ({ narration: 'Bitti.', suggestions: [], durationMs: 0, costUsd: 0 }) as never);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, ada.id).id;
  const maren = game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
  const seats = { ada: new Seat(), bora: new Seat() };
  hub.connect(seats.ada as unknown as WebSocket, ada, lira);
  hub.connect(seats.bora as unknown as WebSocket, bora, maren);
  return { game, hub, seats, lira, maren };
}

const seen = (seat: Seat, id: string) => (seat.last('party') ?? seat.last('welcome'))!.party.find((view) => view.id === id)!;

describe('what the others at the table are shown of a character', () => {
  it('leaves out what it has left to spend, and nothing else', () => {
    const { game, seats, lira, maren } = seated();
    game.grantInspiration(lira, 'cesaret');
    // Bora plays Maren, a Cleric: Bora sees her spell slots and uses, Ada does not.
    expect(seen(seats.bora, maren)).toMatchObject({ slots: expect.any(Array), resources: expect.any(Object) });
    const others = seen(seats.ada, maren);
    expect(others).not.toHaveProperty('slots');
    expect(others).not.toHaveProperty('resources');
    expect(others).not.toHaveProperty('portent');
    // Hit Points, the sheet with what the class gives at most, and the pack are for everyone.
    expect(others).toMatchObject({ hp: expect.any(Number), hpMax: expect.any(Number), sheet: { spellcasting: { slotsMax: expect.any(Array) } }, inventory: expect.any(Array) });
    expect(Object.keys(others).sort()).toEqual(Object.keys(seen(seats.bora, maren)).filter((key) => !(OWN_EYES_ONLY as readonly string[]).includes(key)).sort());
    expect(others).not.toHaveProperty('casts');
    expect(seen(seats.bora, maren)).toHaveProperty('casts');
    // And the other way round.
    expect(seen(seats.ada, lira)).toHaveProperty('resources');
    expect(seen(seats.bora, lira)).not.toHaveProperty('resources');
  });

  it('greets a player who joins with the same view', () => {
    const { hub, lira, maren } = seated();
    const tab = new Seat();
    hub.connect(tab as unknown as WebSocket, bora, maren);
    const party = tab.last('welcome')!.party;
    expect(party.find((view) => view.id === maren)).toHaveProperty('slots');
    expect(party.find((view) => view.id === lira)).not.toHaveProperty('slots');
  });

  it('shows a character to whoever stands in for it while its player is away', () => {
    const { game, seats, lira, maren } = seated();
    seats.bora.leave();
    game.grantInspiration(lira, 'cesaret');
    expect(seen(seats.ada, maren)).toHaveProperty('slots');
  });

  it('sends the options of a turn only to whoever may take it', () => {
    const { game, seats } = seated();
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    for (let steps = 0; steps < 40 && game.inCombat; steps += 1) {
      const request = game.rollRequest();
      if (request) {
        game.answerRoll(request.characterId, true);
        continue;
      }
      const combat = game.combatView()!;
      if (!combat.options) break;
      const [mine, theirs] = game.ownerOf(combat.currentId) === ada.id ? [seats.ada, seats.bora] : [seats.bora, seats.ada];
      expect(mine.last('combat')!.combat).toHaveProperty('options');
      expect(theirs.last('combat')!.combat).not.toHaveProperty('options');
      expect(theirs.last('combat')!.combat).toMatchObject({ currentId: combat.currentId, combatants: expect.any(Array) });
      game.command({ type: 'end_turn', actorId: combat.currentId });
    }
    expect(seats.ada.got.some((message) => message.type === 'combat' && message.combat?.options !== undefined)).toBe(true);
    expect(seats.bora.got.some((message) => message.type === 'combat' && message.combat?.options !== undefined)).toBe(true);
  });

  it('hands the options on when the player whose turn it is leaves the table', () => {
    const { game, seats } = seated();
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    for (let request = game.rollRequest(); request; request = game.rollRequest()) game.answerRoll(request.characterId, true);
    for (let steps = 0; steps < 40 && game.inCombat && !game.combatView()?.options; steps += 1) {
      const request = game.rollRequest();
      if (request) game.answerRoll(request.characterId, true);
    }
    const combat = game.combatView()!;
    expect(combat.options, 'a turn of the party').toBeDefined();
    const [mine, theirs] = game.ownerOf(combat.currentId) === ada.id ? [seats.ada, seats.bora] : [seats.bora, seats.ada];
    expect(theirs.last('combat')!.combat).not.toHaveProperty('options');
    mine.leave();
    expect(theirs.last('combat')!.combat).toHaveProperty('options');
    expect(seen(theirs, combat.currentId)).toHaveProperty('resources');
  });

  it('keeps what a Short Rest gave back out of the log the table reads', () => {
    const save = unsavedParty();
    const log = new EventLog(save);
    const game = new Game({ log, rng: seededRng(1), store: new GameStore(save) });
    const told: string[] = [];
    log.subscribe((event) => told.push(JSON.stringify(event)));
    const zehra = game.createCharacter(hero('zehra', 10).build);
    game.command({ type: 'cast', actorId: zehra.id, spell: 'fly', targets: [zehra.id] });
    // The GM's tool hears it; the line everyone reads says only that she rested.
    expect(game.shortRest()[0]).toMatch(/geri gelen Büyü Haneleri: 5\. seviye/);
    expect(told.some((line) => /short_rest/.test(line))).toBe(true);
    expect(told.join('\n')).not.toMatch(/geri gelen/);
  });

  it('tells the GM to keep it out of the story', () => {
    const { game } = seated();
    expect(buildSystemPrompt(game)).toMatch(/What a character has left of its spell slots and class features is its own player's to tell/);
  });
});

describe('what the table is shown of a dark place', () => {
  /** Rolls the Initiative the fight waits for. */
  const begin = (game: Game): void => {
    for (let request = game.rollRequest(); request?.kind === 'initiative'; request = game.rollRequest()) game.answerRoll(request.characterId, true);
  };

  it('starts the fight in the light the Game Master names', async () => {
    const { game, seats, lira } = seated();
    const started = buildGmTools(game)
      .find((entry) => entry.name === 'start_combat')!
      .handler({ monsters: [{ monster: 'goblin-warrior' }], light: 'dark' } as never, {} as never);
    begin(game);
    await started;
    const combat = seats.bora.last('combat')!.combat!;
    expect(combat).toMatchObject({ light: 'dark', lit: expect.any(Array) });
    expect(combat.lit).toHaveLength(combat.board!.height);
    // Lira came with a Torch; Maren, a Dwarf, sees in the dark and carries hers unlit.
    expect(combat.lights).toEqual([expect.objectContaining({ name: 'Torch', carriedBy: lira })]);
    const lines = game.log.recent(50).flatMap((event) => (event.type === 'combat' ? event.lines : []));
    expect(lines).toContain('Lira Torch yakıyor.');
  });

  it('leaves the light out of a fight in a bright place', () => {
    const { game, seats } = seated();
    game.startCombat({ monsters: [{ monster: 'goblin-warrior' }] });
    begin(game);
    const combat = seats.ada.last('combat')!.combat!;
    expect(combat).not.toHaveProperty('light');
    expect(combat).not.toHaveProperty('lit');
    expect(combat).not.toHaveProperty('lights');
    expect(game.combatBrief()).not.toMatch(/The place is in/);
    expect(combat.combatants.every((one) => one.unseen === undefined && one.at !== undefined)).toBe(true);
  });

  it('takes the light of a scenario fight from the map of the place', () => {
    const { game } = seated();
    game.startScenario('getting-used-to-the-sun');
    game.startScenarioEncounter('lagim');
    begin(game);
    expect(game.combatView()).toMatchObject({ light: 'dark' });
    // The Game Master reads it with the fight.
    expect(game.combatBrief()).toMatch(/^Round 1\. Zones: .*\. The place is in Darkness\.\n/);
  });
});
