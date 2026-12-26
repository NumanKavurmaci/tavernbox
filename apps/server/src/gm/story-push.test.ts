import { seededRng } from '@dnd/rules-engine';
import { loadScenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { alreadyKnown, calledTo, elsewhere, foundAgain, freshOptions, givesWay, isForWaitingFight, keepsFailing, maybeTrue, namedPlace, oneWayEach, storyPush, talkedOut, clueFound, ownWay, waitingScenes, winsOver, withoutWayBack } from './story-push.ts';

const table = (id: string) => {
  const save = unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng: seededRng(1), store: new GameStore(save), seedParty: true });
  game.startScenario(id);
  const turn = (busy = false) => {
    log.append({ type: 'narration', text: 'Biri testiyi bırakıyor.' });
    log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text: 'Bakıyorum.' });
    return storyPush(game, busy);
  };
  /** What the party is here for comes first, before anything has stood still. */
  const offer = turn();
  return { game, log, turn, offer };
};

const log = (game: Game, text: string, player = false) =>
  game.log.append(player ? { type: 'player_action', actor: 'Ada', characterId: 'lira', text } : { type: 'narration', text });

describe('storyPush', () => {
  const scenario = loadScenario('sleepwalkers', 'tr');

  it('says in the first turn what the players are here for', () => {
    const { offer } = table('sleepwalkers');
    expect(offer?.order).toContain(scenario.start.hooks[0]);
  });

  it('hands out something to learn, a road and a step of the clock in turn', () => {
    const { turn } = table('sleepwalkers');
    const pushes = Array.from({ length: 6 }, () => turn()).filter((push) => push !== undefined);
    expect(pushes).toHaveLength(3);
    expect(scenario.clues.some(({ text }) => pushes[0]!.order.includes(text))).toBe(true);
    expect(pushes[1]!.order).toContain('One of the options is to go there');
    expect(pushes[2]!.call).toEqual({ name: 'advance_clock', args: { clock: 'kok-salma' } });
  });

  it('hands a clue out once when it was told, and once more when the story left it out', () => {
    const { game, turn } = table('sleepwalkers');
    const clueOf = (order = '') => scenario.clues.find(({ text }) => order.includes(text));
    const first = Array.from({ length: 2 }, () => turn()).map((push) => clueOf(push?.order)).find(Boolean)!;
    const later = Array.from({ length: 24 }, () => turn()).map((push) => clueOf(push?.order)?.id);
    expect(later.filter((id) => id === first.id)).toHaveLength(1);

    const other = table('sleepwalkers');
    const told = Array.from({ length: 2 }, () => other.turn()).map((push) => clueOf(push?.order)).find(Boolean)!;
    log(other.game, told.text);
    expect(alreadyKnown(other.game)).toBe('');
    const after = Array.from({ length: 24 }, () => other.turn()).map((push) => clueOf(push?.order)?.id);
    expect(after).not.toContain(told.id);
    expect(alreadyKnown(other.game)).toContain(told.text);
    expect(alreadyKnown(game)).toContain(first.text);
  });

  it('leaves the later evenings to the story: they do not pass while somebody talks', () => {
    const { turn, game } = table('king-who-dies-tomorrow');
    const calls = Array.from({ length: 30 }, () => {
      const push = turn();
      if (push?.call?.name === 'advance_clock') game.advanceClock(push.call.args.clock);
      return push?.call?.name === 'advance_clock' ? push.call.args.clock : undefined;
    }).filter((clock) => clock !== undefined);
    expect(calls.filter((clock) => clock === 'aksam-cani-saati').length).toBeLessThanOrEqual(1);
  });

  it('brings the attack of the first evening on by itself, once the party has sat there a while', () => {
    const { turn, game } = table('king-who-dies-tomorrow');
    const started = Array.from({ length: 12 }, () => {
      const push = turn();
      if (push?.call?.name === 'start_encounter') game.startScenarioEncounter(push.call.args.encounter);
      return push?.call?.name === 'start_encounter' ? push.call.args.encounter : undefined;
    }).filter((id) => id !== undefined);
    expect(started).toEqual(['aksam-cani']);
  });

  // In a long game the clock moved first every time, and the talk at the cage never came.
  it('brings on a talk of the notes, which no fight opens', () => {
    const cage = loadScenario('getting-used-to-the-sun', 'tr').encounters.find(({ id }) => id === 'kafesin-onu')!;
    const { game, turn } = table('getting-used-to-the-sun');
    // The clock moves as the pushes ask, so the game is never where it was before.
    const orders = Array.from({ length: 30 }, () => {
      const push = turn();
      if (push?.call?.name === 'advance_clock') game.advanceClock(push.call.args.clock);
      return push?.order ?? '';
    });
    expect(orders.filter((order) => order.includes(cage.situation))).toHaveLength(1);
  });

  it('knows the scenes that wait here, and the reward that is for one of them', () => {
    const { game } = table('king-who-dies-tomorrow');
    game.moveParty('mutfak-dehlizi');
    log(game, 'Soğan soyan adama yaklaşıyorum.', true);
    expect(waitingScenes(game).map(({ id }) => id)).toEqual(['terlemeyen-ascilar']);
    expect(isForWaitingFight(game, 'Terlemeyen aşçılar mutfaktan çıkarılır.')).toBe(true);
    expect(isForWaitingFight(game, 'Senet bulunur.')).toBe(false);
    game.startScenarioEncounter('terlemeyen-ascilar');
    expect(waitingScenes(game)).toEqual([]);
  });

  it('brings a scene to its end when the party has stayed at one place for long', () => {
    const { turn } = table('sleepwalkers');
    const pushes = Array.from({ length: 24 }, () => turn()?.order ?? '');
    const ends = pushes.flatMap((order, index) => (order.includes('This scene has lasted long enough') ? [index] : []));
    expect(ends.length).toBeGreaterThan(1);
    expect(ends[1]! - ends[0]!).toBeGreaterThanOrEqual(9);
  });

  it('hands a clue of the place to a deed that succeeds, each once', () => {
    const { game } = table('smiling-island');
    const first = clueFound(game);
    expect(first).toBeDefined();
    log(game, first!);
    expect(clueFound(game)).not.toBe(first);
  });

  it('calls nobody back to the road of the notes who has gone their own way', () => {
    const { game, turn } = table('sleepwalkers');
    turn();
    ownWay(game);
    const orders = Array.from({ length: 24 }, () => turn()?.order).filter(Boolean);
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.every((order) => order!.includes('a way of their own'))).toBe(true);
  });

  it('leaves a scene that an hour sets off to the hour', () => {
    const { game } = table('king-who-dies-tomorrow');
    log(game, 'Kralla konuşuyorum.', true);
    expect(waitingScenes(game)).toEqual([]);
    expect(waitingScenes(game, true).map(({ id }) => id)).toEqual(['aksam-cani']);
  });

  it('keeps one option for each place', () => {
    const { game } = table('king-who-dies-tomorrow');
    const options = ['Krallar Yokuşu\'na gitmek', 'Krallar Yokuşu\'na doğru yürümek', 'Emin ile konuşmak'];
    expect(oneWayEach(game, options)).toEqual([options[0], options[2]]);
  });

  it('offers the same thing to do no more than twice', () => {
    const { game } = table('forty-days');
    const offer = ['Hasene ile konuşmak', 'Eğri Fener\'e gitmek'];
    expect(freshOptions(game, offer)).toEqual(offer);
    expect(freshOptions(game, ['Hasene ile köyün durumu hakkında konuşmak'])).toHaveLength(1);
    expect(freshOptions(game, offer)).toEqual(['Eğri Fener\'e gitmek']);
  });

  it('waits for a turn that has a matter of its own, and counts anew after a step', () => {
    const { game, turn } = table('sleepwalkers');
    expect([turn(true), turn(true), turn(true)]).toEqual([undefined, undefined, undefined]);
    expect(turn(true)).toBeDefined();
    expect([turn(true), turn()].map(Boolean)).toEqual([false, true]);
    turn();
    game.moveParty('degirmen');
    expect(turn()).toBeUndefined();
  });

  it('does not tell again what the story has told', () => {
    const { log, turn } = table('sleepwalkers');
    log.append({ type: 'narration', text: scenario.clues[0]!.text });
    turn();
    expect(turn()?.order).not.toContain(`players learn this, plainly and completely, through something they see or somebody who says it: "${scenario.clues[0]!.text}"`);
  });

  it('knows what a check has shown already', () => {
    const { game, log } = table('dying-light');
    const line = (text: string) => {
      log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text });
      return foundAgain(game);
    };
    expect(line('İskeledeki izleri inceleyin')).toBe(false);
    while (!game.abilityCheck({ characterId: 'lira', skill: 'investigation', dc: 5, reason: 'İskeledeki izleri ve ağlardaki yırtıkları incelemek için.' }).success);
    expect(line('İskeledeki izleri inceleyin')).toBe(true);
    expect(line('Kekik Nine ile konuşuyorum')).toBe(false);
  });

  it('says who of the named people is somewhere else, and names nobody the players have not heard of', () => {
    const { game, log, turn } = table('dying-light');
    log.append({ type: 'narration', text: 'Muhtar Bozdoğan ile Sarpkan size bakıyor.' });
    turn();
    expect(elsewhere(game)).not.toMatch(/Not here:[^.]*Bozdoğan/);
    expect(elsewhere(game)).toContain('place these here: Muhtar Bozdoğan');
    game.moveParty('sarp-fener');
    turn();
    expect(elsewhere(game)).toContain('Muhtar Bozdoğan (Martıdere köyü), Sarpkan (Martıdere köyü)');
    expect(elsewhere(game)).not.toContain('Yelda');
  });

  it('calls the party on to a place it has not seen, not back to where it came from', () => {
    const { game, turn } = table('sleepwalkers');
    game.moveParty('koru-kiyisi');
    game.moveParty('koy-meydani');
    game.moveParty('degirmen');
    const road = Array.from({ length: 24 }, () => turn()).find((push) => push?.order.includes('One of the options is to go there'));
    const fresh = scenario.locations.find(({ id, name }) => !['koru-kiyisi', 'koy-meydani', 'degirmen'].includes(id) && road?.order.includes(`The next step lies at ${name}`))!;
    // Over places it knows the party goes in one turn.
    const goals = [calledTo(game), calledTo(game), calledTo(game), calledTo(game)].map((called) => called?.to);
    expect(goals).toEqual([fresh.id, fresh.id, fresh.id, undefined]);
  });

  it('knows a place by its name, with a suffix on it', () => {
    const { game } = table('forty-days');
    game.moveParty('iskele');
    expect(namedPlace(game, 'Köy meydanına, Hasene\'nin yanına gitmek')?.to).toBe('meydan');
    expect(namedPlace(game, 'Palamut ile konuşmak')).toBeUndefined();
  });

  it('counts to and fro as standing still, and offers no way back while something new lies ahead', () => {
    const { game, turn } = table('dying-light');
    turn();
    game.moveParty('yamac-patikasi');
    expect(withoutWayBack(game, ['Martıdere köyüne dönmek', 'Sarp Fener\'e tırmanmak'])).toEqual(['Sarp Fener\'e tırmanmak']);
    expect(turn()).toBeUndefined();
    game.moveParty('martidere');
    expect(turn()).toBeDefined();
    log(game, 'Sarpkan bardağı bırakıyor.');
    game.moveParty('yamac-patikasi');
    log(game, 'Sarpkan\'a ne gördüğünü soruyorum.', true);
    expect(elsewhere(game)).toContain('Sarpkan is at Martıdere köyü');
  });

  it('sees two failed turns in a row, and lines that everybody says', () => {
    const { game, log, turn } = table('sleepwalkers');
    const attempt = (success: boolean) => {
      log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text: 'Deniyorum.' });
      log.append({ type: 'ability_check', characterId: 'lira', characterName: 'Lira', ability: 'dex', mode: 'normal', dc: 12, success, rolls: [5], natural: 5, modifier: 0, total: 5 });
      log.append({ type: 'narration', text: '"Kim var orada?" diye bağırıyor biri. "Dur."' });
    };
    attempt(true);
    attempt(false);
    turn();
    expect(keepsFailing(game)).toBe(false);
    attempt(false);
    attempt(false);
    log.append({ type: 'player_action', actor: 'Ada', characterId: 'lira', text: 'Yine deniyorum.' });
    expect(keepsFailing(game)).toBe(true);
    expect(alreadyKnown(game)).toContain('Nobody says them again: "Kim var orada?"');
    turn();
    turn();
    expect(keepsFailing(game)).toBe(false);
  });

  it('sends the party where the story has pointed, and keeps to itself where a lost one is', () => {
    const { game, turn } = table('forty-days');
    game.moveParty('egri-fener');
    log(game, 'Çizikler taş ocağına doğru uzanıyor. "Emre" diye bir ad kazınmış.');
    const orders = Array.from({ length: 8 }, () => turn()?.order ?? '').join('');
    expect(orders).toContain('The next step lies at Ocağın ağzı');
    log(game, 'Emre nerede, diye soruyorum.', true);
    expect(elsewhere(game)).toContain('Emre is not here');
    expect(elsewhere(game)).not.toContain('Batık filo');
  });

  it('has somebody who is asked again tell what they know, each thing once', () => {
    const { game, turn } = table('king-who-dies-tomorrow');
    game.moveParty('mutfak-dehlizi');
    turn();
    const cook = loadScenario('king-who-dies-tomorrow', 'tr').npcs.find(({ id }) => id === 'beliz')!;
    const ask = (line: string) => {
      log(game, line, true);
      return givesWay(game, line);
    };
    expect(ask("Beliz'e yaklaşıyorum.")).toBe('');
    expect(ask("Beliz'e aşçıları soruyorum.")).toBe('');
    expect(ask('Beliz ile konuşmak')).toContain(cook.knows[0]);
    expect(ask('Beliz ile konuşmak')).toContain(cook.knows[1]);
    expect(ask('Beliz ile konuşmak')).toContain('has told the players all they know');
  });

  it('leaves an arena alone', () => {
    const { turn } = table('when-the-bell-rings');
    expect(Array.from({ length: 6 }, () => turn()).filter(Boolean)).toEqual([]);
  });
});

describe('what the players bring about themselves', () => {
  it('asks about a bargain the last stories have struck, and about nothing else', () => {
    const { game } = table('forty-days');
    log(game, 'Palamut elini uzatıyor. "İskele sizin olsun, anlaştık mı?"');
    log(game, 'Elini sıkıyorum.', true);
    log(game, '"Anlaştık o halde," diyor Palamut ve iskeleyi gösteriyor.');
    log(game, 'Denize bakıyorum.', true);
    const { told, facts } = maybeTrue(game);
    expect(facts.map(({ flag }) => flag)).toEqual(['palamut-anlasma']);
    expect(told).toContain('Elini sıkıyorum');
    expect(told).not.toContain('Denize bakıyorum');
    game.markFlag('palamut-anlasma');
    log(game, 'Rüzgâr dönüyor.');
    log(game, 'Denize bakıyorum.', true);
    expect(maybeTrue(game).facts).toEqual([]);
  });

  it('sends beginners to no place meant for a far stronger party', () => {
    const { game, turn } = table('forty-days');
    game.moveParty('iskele');
    const orders = Array.from({ length: 24 }, () => turn()?.order ?? '').join('\n');
    expect(orders).toContain('The next step lies at');
    expect(orders).not.toContain('The next step lies at Sığlığın üstü');
  });

  it('lets no days pass in the middle of a talk', () => {
    const { turn } = table('forty-days');
    const calls = Array.from({ length: 30 }, () => turn()?.call).flatMap((call) => (call?.name === 'advance_clock' ? [call.args.clock] : []));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls).not.toContain('forty-days');
  });

  it('takes going on with a talk for no attempt to win anybody over', () => {
    expect(winsOver('Palamut ile konuşmaya devam etmek')).toBe(false);
    expect(winsOver('Palamut ile pazarlık yapmak')).toBe(true);
    expect(winsOver('Eski sahipler neden döndü, diye soruyorum.')).toBe(false);
  });

  it('lets the dice fall twice for one talk', () => {
    const { game, log: events } = table('forty-days');
    const press = () => {
      events.append({ type: 'player_action', actor: 'Ada', characterId: 'tavi', text: 'Onu ikna ediyorum.' });
    };
    const roll = () => game.abilityCheck({ characterId: 'tavi', skill: 'persuasion', dc: 15, reason: 'ikna' });
    press();
    roll();
    press();
    expect(talkedOut(game)).toBe(false);
    roll();
    press();
    expect(talkedOut(game)).toBe(true);
    for (let turns = 0; turns < 5; turns += 1) press();
    expect(talkedOut(game)).toBe(false);
  });
});
