import { seededRng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { FIGHT_MAPS, fightMap, fightMapBoards } from './fight-maps.ts';
import { Game } from './game.ts';
import { unsavedParty } from './party-save.ts';
import { hero } from './rules/helpers.ts';
import { GameStore } from './store.ts';

describe('the maps a Game Master picks from', () => {
  it('are fought on exactly as their pictures show them', () => {
    const pictures = fightMapBoards();
    expect(pictures.map(({ id }) => id)).toEqual(FIGHT_MAPS);
    for (const { id, board } of pictures) {
      const save = unsavedParty();
      const game = new Game({ log: new EventLog(save), rng: seededRng(7), store: new GameStore(save), language: 'en' });
      game.createCharacter(hero('aldric', 3).build);
      game.startCombat({ monsters: [{ monster: 'goblin-warrior' }], map: fightMap(id) });
      while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
      const fought = game.combatView()!.board!;
      expect([fought.theme, fought.ground, fought.height5], id).toEqual([board.theme, board.ground, board.height5]);
    }
  });
});
