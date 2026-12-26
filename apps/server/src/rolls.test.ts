import { PLAYER_ROLLS, RuleError, seededRng, type PlayerRoll, type Rng } from '@dnd/rules-engine';
import type { GameEvent, RollRequestView } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { loadScenario } from '@dnd/scenarios';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { Game, GameError } from './game.ts';
import { buildGmTools } from './gm/tools.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, fight, move, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/**
 * The rolls players make, on the server: the game waits for the character's
 * player, tells the table what it waits for, and rolls by itself when the
 * player is not there or takes too long.
 */

/** The rolls the first tables left to their players: the tests of saves and checks keep to them. */
const SAVES_ONLY: readonly PlayerRoll[] = ['save', 'check'];

function table(rng: Rng = seededRng(1), options: { save?: ReturnType<typeof unsavedParty>; attended?: boolean; limit?: number; rolls?: readonly PlayerRoll[] } = {}) {
  const save = options.save ?? unsavedParty();
  const log = new EventLog(save);
  const game = new Game({ log, rng, store: new GameStore(save), seedParty: true, rules: { playerRolls: options.rolls ?? SAVES_ONLY, ...(options.limit ? { heroicInspirationLimit: options.limit } : {}) } });
  if (options.attended !== false) game.attended = () => true;
  const events: GameEvent[] = [];
  log.subscribe((event) => events.push(event));
  return { game, events, save };
}

/** A fight with giant spiders, whose webs force a save, played until the game waits for a roll. */
function untilAsked(seed: number, options: Parameters<typeof table>[1] = {}) {
  const made = table(seededRng(seed), options);
  made.game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
  for (let steps = 0; made.game.inCombat && !made.game.rollRequest() && steps < 200; steps += 1) made.game.command(move(made.game));
  const request = made.game.rollRequest();
  if (!request) throw new Error(`Seed ${seed} never asked for a roll`);
  return { ...made, request };
}

describe('a fight that waits for a roll', () => {
  it('stops at a character\'s saving throw until its player rolls it', () => {
    const { game, events, request } = untilAsked(2);
    expect(request).toMatchObject({ kind: 'save', roll: 'save', ability: 'dex', source: 'Web', actor: expect.stringMatching(/^Giant Spider/) });
    expect(request.characterName).toBe(game.character(request.characterId).build.name);
    expect(request.bonuses.length).toBeGreaterThan(0);
    expect(request).not.toHaveProperty('fallback');
    expect(JSON.stringify(request)).not.toMatch(/"dc"/);
    // Nothing of the turn that waits is in the log yet, and nobody acts meanwhile.
    const logged = events.length;
    expect(game.combatView()!.options, 'the enemy whose turn waits is still up').toBeUndefined();
    expect(() => game.command({ type: 'end_turn', actorId: request.characterId })).toThrow(/waits for/);
    expect(() => game.answerRoll('nobody', true)).toThrow(GameError);
    const changes: string[] = [];
    game.subscribe((change) => changes.push(change));
    const report = game.answerRoll(request.characterId, true)!;
    expect(changes).toContain('roll');
    expect(events.length).toBeGreaterThan(logged);
    expect(report.lines.join('\n')).toMatch(/Web/);
  });

  it('is fought to its end with every save rolled by a player', () => {
    for (const seed of [1, 2, 3]) {
      const { game, events } = table(seededRng(seed));
      game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
      const asked = fight(game);
      expect(asked.length, `seed ${seed}`).toBeGreaterThan(0);
      expect(asked.every((request) => request.kind !== 'inspiration' || request.failed !== undefined)).toBe(true);
      // Every save of a character in the log was asked for first.
      const saved = events.flatMap((event) => (event.type === 'combat' ? event.events : [])).filter((event) => event.type === 'save' && !event.automatic && !event.combatantId.startsWith('giant-spider'));
      expect(asked.filter((request) => request.kind === 'save').length).toBe(saved.length - asked.filter((request) => request.kind === 'inspiration' && request.roll === 'save').length);
      expect(game.rollRequest()).toBeNull();
    }
  });

  it('plays the same fight with nobody at the table, without waiting', () => {
    const { game } = table(seededRng(2), { attended: false });
    game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
    expect(fight(game)).toEqual([]);
  });

  it('rolls for a player who is gone, and drops the roll when the GM ends the fight', () => {
    const settled = untilAsked(2);
    const before = settled.events.length;
    expect(settled.game.settleRoll()).toBeDefined();
    expect(settled.events.length).toBeGreaterThan(before);
    expect(settled.game.settleRoll(), 'nothing left to settle').toBeUndefined();

    const ended = untilAsked(2);
    ended.game.endCombat('none');
    expect(ended.game.rollRequest()).toBeNull();
    expect(ended.game.inCombat).toBe(false);
  });

  it('goes on from an enemy turn that waited when the game is loaded again', () => {
    const { save } = untilAsked(2);
    const again = table(seededRng(9), { save, attended: false }).game;
    expect(again.rollRequest()).toBeNull();
    const view = again.combatView();
    // The turn that waited was played: a party member is up, or the fight is over.
    if (view) expect(view.combatants.find((entry) => entry.id === view.currentId)!.side).toBe('party');
  });
});

describe('Heroic Inspiration from the GM', () => {
  it('is given once, up to the limit of the table\'s rules, and told to the table', () => {
    const { game, events } = table();
    expect(game.views().find((view) => view.id === 'doran')!.heroicInspiration).toBe(0);
    expect(game.grantInspiration('doran', 'muhafızı kandırdı')).toMatch(/Doran now holds Heroic Inspiration/);
    expect(game.views().find((view) => view.id === 'doran')!.heroicInspiration).toBe(1);
    expect(events.at(-1)).toMatchObject({ type: 'character', kind: 'inspiration', characterId: 'doran', text: 'Doran Heroic Inspiration kazandı: muhafızı kandırdı.' });
    expect(() => game.grantInspiration('doran')).toThrow(/already holds/);
    expect(() => game.grantInspiration('kimse')).toThrow(GameError);

    const roomy = table(seededRng(1), { limit: 2 }).game;
    roomy.grantInspiration('doran');
    roomy.grantInspiration('doran');
    expect(roomy.character('doran').heroicInspiration).toBe(2);
    expect(() => roomy.grantInspiration('doran')).toThrow(/2 at most/);
  });

  it('reaches a character in the middle of a fight, and is its player\'s to spend', () => {
    const { game } = table(seededRng(2));
    game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
    for (const view of game.views()) game.grantInspiration(view.id);
    const asked = fight(game, (request) => request.kind !== 'inspiration');
    const offers = asked.filter((request) => request.kind === 'inspiration');
    expect(offers.length).toBeGreaterThan(0);
    // Every offer was declined, so everyone who lived still holds theirs.
    for (const view of game.views()) expect(view.heroicInspiration).toBe(1);
  });

  it('is spent when its player says so', () => {
    const { game } = table(seededRng(2));
    game.startCombat({ monsters: [{ monster: 'giant-spider', count: 2 }] });
    for (const view of game.views()) game.grantInspiration(view.id);
    const asked = fight(game);
    const spenders = new Set(asked.filter((request) => request.kind === 'inspiration').map((request) => request.characterId));
    expect(spenders.size).toBeGreaterThan(0);
    for (const view of game.views()) expect(view.heroicInspiration, view.id).toBe(spenders.has(view.id) ? 0 : 1);
  });
});

describe('a roll the GM asks for', () => {
  it('waits for the character\'s player, one roll after the other', async () => {
    const { game, events } = table(seededRng(4));
    const check = game.askAbilityCheck({ characterId: 'lira', skill: 'athletics', dc: 12, reason: 'surdan atlıyor' });
    const save = game.askSavingThrow({ characterId: 'maren', ability: 'dex', dc: 12, reason: 'ok tuzağı' });
    await Promise.resolve();
    expect(game.rollRequest()).toMatchObject({ kind: 'check', characterId: 'lira', characterName: 'Lira', skill: 'athletics', source: 'surdan atlıyor', bonuses: [{ label: 'Strength', value: 3 }, { label: 'Proficiency', value: 2 }] });
    expect(events).toHaveLength(0);
    game.answerRoll('lira', true);
    expect((await check).reason).toBe('surdan atlıyor');
    await Promise.resolve();
    expect(game.rollRequest()).toMatchObject({ kind: 'save', characterId: 'maren', ability: 'dex', source: 'ok tuzağı' });
    game.settleRoll();
    expect((await save).characterId).toBe('maren');
    expect(events.map((event) => event.type)).toEqual(['ability_check', 'saving_throw']);
    expect(game.rollRequest()).toBeNull();
  });

  it('offers Heroic Inspiration on a failure and keeps what the player decides', async () => {
    const { game } = table(seededRng(4));
    game.grantInspiration('tavi');
    const check = game.askAbilityCheck({ characterId: 'tavi', skill: 'athletics', dc: 30, reason: 'imkânsız' });
    await Promise.resolve();
    game.answerRoll('tavi', true);
    expect(game.rollRequest()).toMatchObject({ kind: 'inspiration', characterId: 'tavi', failed: { natural: expect.any(Number) } });
    game.answerRoll('tavi', true);
    expect((await check).success).toBe(false);
    expect(game.character('tavi').heroicInspiration).toBe(0);
  });

  it('is rolled at once when nobody plays the character, and refuses a character nobody knows', async () => {
    const { game } = table(seededRng(4), { attended: false });
    expect((await game.askSavingThrow({ characterId: 'maren', ability: 'wis', dc: 10 })).modifier).toBe(5);
    expect(game.rollRequest()).toBeNull();
    await expect(game.askAbilityCheck({ characterId: 'kimse', skill: 'stealth', dc: 10 })).rejects.toThrow(GameError);
    // The roll after a refused one is still made.
    expect((await game.askAbilityCheck({ characterId: 'doran', skill: 'stealth', dc: 10 })).modifier).toBe(7);
  });

  it('comes through the GM\'s tools', async () => {
    const { game } = table(seededRng(4));
    const tools = buildGmTools(game);
    const call = (name: string, args: Record<string, unknown>) => tools.find((entry) => entry.name === name)!.handler(args as never, {} as never);
    const granted = await call('grant_inspiration', { character: 'Lira', reason: 'kendini öne attı' });
    expect(granted.content[0]).toMatchObject({ text: expect.stringMatching(/Lira now holds/) });
    expect((await call('grant_inspiration', { character: 'Lira', reason: 'yine' })).isError).toBe(true);
    const save = call('saving_throw', { character: 'lira', ability: 'dex', dc: 25, reason: 'çöken tavan' });
    await Promise.resolve();
    await Promise.resolve();
    expect(game.rollRequest()).toMatchObject({ kind: 'save', characterId: 'lira' });
    game.answerRoll('lira', true);
    if (game.rollRequest()) game.answerRoll('lira', false);
    expect((await save).content[0]).toMatchObject({ text: expect.stringMatching(/Lira dex saving throw.*against DC 25/) });
  });
});

/* ------------------------------ the table ------------------------------ */

/** Two players at a table, each with one character, in a fight that waits for a roll. */
function seated(rollTimeoutMs?: number, holdSeatMs?: number) {
  for (let seed = 1; seed < 40; seed += 1) {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(seed), store: new GameStore(save), rules: { playerRolls: SAVES_ONLY } });
    const narrated: number[] = [];
    const gm = async () => {
      narrated.push(Date.now());
      return { narration: 'Bitti.', suggestions: [], durationMs: 0, costUsd: 0 } as never;
    };
    const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora] }, quiet, gm, rollTimeoutMs, holdSeatMs);
    const lira = game.createCharacter(SAMPLE_BUILDS.lira, ada.id).id;
    const maren = game.createCharacter(SAMPLE_BUILDS.maren, bora.id).id;
    const seats = { ada: new Seat(), bora: new Seat() };
    hub.connect(seats.ada as unknown as WebSocket, ada, lira);
    hub.connect(seats.bora as unknown as WebSocket, bora, maren);
    game.startCombat({ monsters: [{ monster: 'giant-spider' }] });
    for (let steps = 0; game.inCombat && !game.rollRequest() && steps < 200; steps += 1) game.command(move(game));
    const request = game.rollRequest();
    if (!request) continue;
    const owner = request.characterId === lira ? seats.ada : seats.bora;
    const other = owner === seats.ada ? seats.bora : seats.ada;
    return { game, hub, request, owner, other, narrated };
  }
  throw new Error('No seed asked for a roll');
}

describe('the table while a roll waits', () => {
  it('hears what the game waits for, and only the character\'s player answers', () => {
    const { game, request, owner, other } = seated();
    for (const seat of [owner, other]) {
      const heard = seat.last('roll_request')!;
      expect(heard.request).toMatchObject({ kind: 'save', characterId: request.characterId, source: 'Web' });
      expect(heard.deadline).toBeGreaterThan(Date.now());
    }
    other.say({ type: 'answer_roll', characterId: request.characterId, accept: true });
    expect(other.last('error')).toMatchObject({ code: 'not-your-character' });
    expect(game.rollRequest()).not.toBeNull();
    owner.say({ type: 'answer_roll', characterId: request.characterId, accept: true });
    expect(owner.last('error')).toBeUndefined();
    const next = game.rollRequest();
    expect(other.last('roll_request')!.request).toEqual(next);
    // A roll nobody waits for is refused.
    if (!next) {
      owner.say({ type: 'answer_roll', characterId: request.characterId, accept: true });
      expect(owner.last('error')).toMatchObject({ code: 'rule' });
    }
  });

  it('tells a player who joins late, and rolls for a player who leaves', () => {
    const { game, hub, request, owner, other } = seated();
    const late = new Seat();
    hub.connect(late as unknown as WebSocket, other === undefined ? ada : { id: 'u-cem', username: 'cem' });
    expect(late.last('welcome')).toMatchObject({ roll: { characterId: request.characterId }, rollDeadline: expect.any(Number) });
    owner.leave();
    const after = game.rollRequest();
    expect(after === null || after.characterId !== request.characterId).toBe(true);
  });

  it('keeps the roll for a player whose connection dropped: they make it when they are back, and the game makes it when their place is given up', async () => {
    const back = seated();
    back.owner.drop();
    expect(back.game.rollRequest()).toEqual(back.request);
    const again = new Seat();
    back.hub.connect(again as unknown as WebSocket, back.game.ownerOf(back.request.characterId) === ada.id ? ada : bora);
    expect(again.last('welcome')).toMatchObject({ characterId: back.request.characterId, roll: { characterId: back.request.characterId } });
    again.say({ type: 'answer_roll', characterId: back.request.characterId, accept: true });
    expect(again.last('error')).toBeUndefined();

    const gone = seated(undefined, 20);
    gone.owner.drop();
    expect(gone.game.rollRequest()).toEqual(gone.request);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const after = gone.game.rollRequest();
    expect(after === null || after.characterId !== gone.request.characterId).toBe(true);
  });

  it('rolls for a player who takes too long', async () => {
    const { game, request, other } = seated(15);
    expect(game.rollRequest()).not.toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 60));
    const after = game.rollRequest();
    // Either the fight went on to another roll, which has its own deadline, or nothing waits.
    expect(after === null || after.characterId !== request.characterId || other.got.filter((message) => message.type === 'roll_request').length > 1).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(game.rollRequest(), 'no roll outlives its deadline').toBeNull();
  });
});

describe('the d20s a table leaves to its players', () => {
  const everyRoll = (seed: number, rolls: readonly PlayerRoll[] = PLAYER_ROLLS) => table(seededRng(seed), { rolls });
  const goblins = { monsters: [{ monster: 'goblin-warrior', count: 3 }] };

  it('shows who the party faces while Initiative is rolled: each kind once, a person of the story by name, and nobody unseen', () => {
    const { game } = everyRoll(3);
    game.startScenario('forty-days');
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }, { monster: 'goblin-boss', name: 'Zırıl' }, { monster: 'goblin-warrior' }, { monster: 'invisible-stalker' }] });
    const { appearance } = loadScenario('forty-days').npcs.find(({ name }) => name === 'Zırıl')!;
    const request = game.rollRequest()!;
    expect(request.roll).toBe('initiative');
    expect(request.foes).toEqual([
      { ref: 'goblin-warrior', name: 'Goblin Warrior', count: 3 },
      { ref: 'goblin-boss', name: 'Zırıl', count: 1, look: appearance },
    ]);
    while (game.rollRequest()?.roll === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    // The list belongs to the Initiative roll alone: afterwards the view of the fight tells who is there.
    expect(game.combatView()!.combatants.find((c) => c.ref === 'invisible-stalker')).toMatchObject({ unseen: true });
    for (let request = game.rollRequest(); request; request = game.rollRequest()) {
      expect(request).not.toHaveProperty('foes');
      game.answerRoll(request.characterId, true);
    }
  });

  it('begins a fight only once every player has rolled Initiative', () => {
    const { game, events } = everyRoll(3);
    const report = game.startCombat(goblins);
    // The fight is on, and has no turn order to show yet.
    expect(game.inCombat).toBe(true);
    expect(game.combatView()).toBeNull();
    expect(report.lines).toEqual([]);
    expect(() => game.startCombat(goblins)).toThrow(/middle of a fight/);
    expect(() => game.longRest()).toThrow(/middle of a fight/);
    const rolled: string[] = [];
    for (let request = game.rollRequest(); request?.kind === 'initiative'; request = game.rollRequest()) {
      expect(request).toMatchObject({ roll: 'initiative', ability: 'dex', source: 'Initiative' });
      rolled.push(request.characterId);
      game.answerRoll(request.characterId, true);
    }
    expect(rolled.sort()).toEqual(game.views().map((view) => view.id).sort());
    expect(game.combatView()).not.toBeNull();
    expect(report.lines.length).toBeGreaterThan(0);
    expect(events.filter((event) => event.type === 'combat').length).toBeGreaterThan(0);
  });

  it('keeps the GM waiting for the turn order until Initiative is rolled', async () => {
    const { game } = everyRoll(5);
    const tools = buildGmTools(game);
    const started = tools.find((entry) => entry.name === 'start_combat')!.handler({ monsters: [{ monster: 'goblin-warrior', count: 2 }] } as never, {} as never);
    let told = false;
    void started.then(() => (told = true));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(told).toBe(false);
    while (game.rollRequest()?.kind === 'initiative') game.answerRoll(game.rollRequest()!.characterId, true);
    const result = await started;
    expect(result.content[0]).toMatchObject({ text: expect.stringMatching(/Öncelik/) });
  });

  it('has the players roll their attacks and their Death Saving Throws through a whole fight', () => {
    const kinds = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { game, events } = everyRoll(seed);
      game.startCombat({ monsters: [{ monster: 'ogre', count: 2 }] });
      const asked = fight(game);
      for (const request of asked) kinds.add(request.kind);
      const attacks = asked.filter((request) => request.kind === 'attack');
      expect(attacks.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const request of attacks) expect(request.target, `seed ${seed}`).toMatch(/^Ogre/);
      // No request tells the players a number of the monsters.
      expect(JSON.stringify(asked)).not.toMatch(/"dc"|"ac"|armorClass/);
      // Every Death Saving Throw in the log was asked for first.
      const dying = events.flatMap((event) => (event.type === 'combat' ? event.events : [])).filter((event) => event.type === 'death_save').length;
      expect(asked.filter((request) => request.kind === 'death').length, `seed ${seed}`).toBe(dying);
    }
    expect([...kinds]).toEqual(expect.arrayContaining(['initiative', 'attack', 'death']));
  });

  it('rolls for the players what the table\'s rules do not leave to them', () => {
    const { game } = everyRoll(2, ['attack']);
    game.startCombat(goblins);
    expect(game.combatView(), 'Initiative was rolled at once').not.toBeNull();
    const asked = fight(game);
    expect(new Set(asked.map((request) => request.kind))).toEqual(new Set(['attack']));
  });
});
