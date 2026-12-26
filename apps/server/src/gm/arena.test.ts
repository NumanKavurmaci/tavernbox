import { seededRng } from '@dnd/rules-engine';
import { loadScenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { arenaOptions, arenaTurn, wantsNoFight } from './arena.ts';

const arena = (scenario = 'when-the-bell-rings') => {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: seededRng(1), store: new GameStore(save), seedParty: true });
  game.startScenario(scenario);
  const say = (text: string) => {
    log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text });
    return arenaTurn(game);
  };
  return { game, log, say };
};

describe('an arena', () => {
  it('opens the gate a player goes at and goes on after the fight, with no AI', async () => {
    const { game, log, say } = arena();
    // The words of a real game, in which each of these was only talked about.
    for (const text of ['Yay Kapısı\'ndan içeri girmek', 'Yay Kapısı', 'Kum Kapısı\'na yaklaşın', 'Büyü kapısından içeri giriyoruz', 'büyü kapısına giriyorus', 'Dev Kapısı\'na yönelmek', 'Yay Kapısı\'na saldırıyoruz', 'Su Kapısı: dövüşe gir']) {
      const begun = await say(text);
      expect(begun, text).toMatchObject({ narration: expect.any(String), suggestions: [] });
      expect(game.inCombat, text).toBe(true);
      log.append({ type: 'narration', text: begun!.narration });
      game.endCombat('party');
      const after = await arenaTurn(game);
      expect(after!.suggestions.filter((option) => option.endsWith(': dövüşe gir')), text).toHaveLength(2);
      log.append({ type: 'narration', text: after!.narration });
    }
    expect(game.encountersFought).toEqual(['yay-kapisi', 'kum-kapisi', 'buyu-kapisi', 'dev-kapisi', 'su-kapisi']);
  });

  it('tells the end of the gate that was fought, whatever was spoken of since', async () => {
    const { game, log, say } = arena();
    await say('Kum Kapısı: dövüşe gir');
    log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text: 'Büyü Kapısı açılmasın!' });
    game.endCombat('party');
    const { told } = loadScenario('when-the-bell-rings', 'tr').encounters.find(({ id }) => id === 'kum-kapisi')!;
    expect(told!.won).toContain((await arenaTurn(game))!.narration);
  });

  it('leaves to the GM what has to be judged', async () => {
    const { game, say } = arena();
    for (const text of ['Yay Kapısı\'ndaki levhaya bakıyorum', 'Hangi kapılar kaldı?', 'Kum Kapısı\'ndaki rakiplerin izlerini takip etmek', 'Kum Kapısı\'na girmek istemiyorum', 'Gürz ile konuşmak', 'Kum Kapısı mı Yay Kapısı mı', 'Long Rest yapıyoruz']) {
      expect(await say(text), text).toBeUndefined();
    }
    expect(game.inCombat).toBe(false);
    const other = arena('dying-light');
    expect(await other.say('Fenere saldırıyoruz')).toBeUndefined();
    expect(arenaOptions(other.game)).toBeUndefined();
  });

  it('walks back to the gates, offers the unopened first, and a rest to the hurt', async () => {
    const { game, log, say } = arena();
    expect(arenaOptions(game)).toEqual(['Kum Kapısı: dövüşe gir', 'Yay Kapısı: dövüşe gir']);
    game.moveParty('revak');
    await say('Kum Kapısı\'na dönüyoruz');
    expect(game.scenario!.locationId).toBe('avlu');
    game.endCombat('party');
    log.append({ type: 'narration', text: 'Kapı iniyor.' });
    game.damage('lira', 3, 'Ateş');
    expect(arenaOptions(game)).toEqual(['Yay Kapısı: dövüşe gir', 'Su Kapısı: dövüşe gir', 'Short Rest yapıyoruz']);
  });

  it('starts no fight for a party that has only come back to the arena', async () => {
    const { game, log } = arena();
    log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text: 'Kum Kapısı: dövüşe gir' });
    game.startScenario('dying-light');
    game.resumeScenario('when-the-bell-rings');
    expect(await arenaTurn(game)).toBeUndefined();
    expect(game.inCombat).toBe(false);
  });

  it('knows a line that wants no fight', () => {
    for (const line of ['Kum Kapısı\'nın levhasındaki kabartmaya bakıyorum, dövüşmek istemiyorum.', 'Levhayı inceliyorum', 'I do not want to fight today']) expect(wantsNoFight(line)).toBe(true);
    for (const line of ['sıradaki kapıya ilerliyoruz', 'Goblinlerle dövüşü başlat', 'Etrafa bakmadan saldırıyoruz', 'hadi savaşalım']) expect(wantsNoFight(line)).toBe(false);
  });

  it('opens the last fight once every gate was won, and leaves the end to the GM', async () => {
    const { game, say } = arena();
    for (const gate of ['kum', 'yay', 'su', 'ucurum', 'buyu', 'dev']) {
      game.startScenarioEncounter(`${gate}-kapisi`);
      game.endCombat('party');
    }
    expect(arenaOptions(game)![0]).toBe('Yedinci Kapı: dövüşe gir');
    // The scenario has written no line for it, so the GM tells it.
    expect(await say('Yedinci Kapı: dövüşe gir')).toBeUndefined();
  });
});
