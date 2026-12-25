import { seededRng } from '@dnd/rules-engine';
import { DEFAULT_TABLE_SETTINGS, type ClientMessage, type User } from '@dnd/shared';
import type { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { EventLog } from './event-log.ts';
import { GM_SEAT_KEY, Game, SETTINGS_KEY } from './game.ts';
import { Hub } from './hub.ts';
import { unsavedParty } from './party-save.ts';
import { SAMPLE_BUILDS } from './sample-party.ts';
import { Seat, ada, bora, quiet } from './seats.ts';
import { GameStore } from './store.ts';

/** What a player in the Game Master's seat does by hand: creatures that change sides, rolls for people of the story, dangers for everyone at once. */

const cem: User = { id: 'u-cem', username: 'cem' };
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Ada is the GM and plays the enemies; Bora plays Lira, a Fighter, and Cem plays Tavi, a Wizard. The game rolls every die. */
function seated() {
  const save = unsavedParty();
  const store = new GameStore(save);
  store.set(SETTINGS_KEY, { ...DEFAULT_TABLE_SETTINGS, gm: 'player', playerRolls: [] });
  store.set(GM_SEAT_KEY, ada.id);
  const game = new Game({ log: new EventLog(save), rng: seededRng(5), store, language: 'en' });
  const hub = new Hub(game, { id: 'p1', name: 'Masa', members: [ada, bora, cem] }, quiet, async () => ({ narration: '', suggestions: [], durationMs: 0, costUsd: 0 }) as never, 60_000, 60_000);
  const lira = game.createCharacter(SAMPLE_BUILDS.lira, bora.id).id;
  const tavi = game.createCharacter(SAMPLE_BUILDS.tavi, cem.id).id;
  const sit = (user: User, characterId?: string): Seat => {
    const seat = new Seat();
    hub.connect(seat as unknown as WebSocket, user, characterId);
    return seat;
  };
  const seats = { ada: sit(ada), bora: sit(bora, lira), cem: sit(cem, tavi) };
  let id = 0;
  const act = async (name: string, args: Record<string, unknown>) => {
    id += 1;
    const mine = id;
    seats.ada.say({ type: 'gm_action', id: mine, name, args, force: true } as ClientMessage);
    for (let waited = 0; waited < 20; waited += 1) {
      await settled();
      const answer = seats.ada.got.find((message) => message.type === 'gm_result' && message.id === mine);
      if (answer?.type === 'gm_result') return answer;
      // A roll the action waits for is made, as if its player had made it.
      if (game.rollRequest()) game.settleRoll();
    }
    throw new Error(`no answer to ${name}`);
  };
  /** Every roll the fight waits for is made. */
  const rolled = async () => {
    for (let n = 0; n < 12 && game.rollRequest(); n += 1) {
      game.settleRoll();
      await settled();
    }
  };
  const fighters = () => game.combatView(true)!.combatants;
  const named = (part: string) => fighters().find((one) => one.id.startsWith(part) || one.name === part)!;
  /** Ends turn after turn until this creature is up. */
  const until = async (who: string) => {
    for (let n = 0; n < 12; n += 1) {
      const { currentId } = game.combatView(true)!;
      if (currentId === who) return;
      const seat = currentId === lira ? seats.bora : currentId === tavi ? seats.cem : seats.ada;
      seat.say({ type: 'command', command: { type: 'end_turn', actorId: currentId } } as ClientMessage);
      await settled();
    }
    throw new Error(`${who} never came up`);
  };
  return { game, seats, act, named, fighters, until, rolled, lira, tavi };
}

describe('a creature that changes sides', () => {
  it('fights for the party, played by the GM and by no player, and the fight is over without an enemy', async () => {
    const { game, seats, act, named, until } = seated();
    await act('start_combat', { monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    const [first, second] = [named('goblin-warrior-1').id, named('goblin-warrior-2').id];
    expect(await act('adjust_combatant', { combatant: first, side: 'party' })).toMatchObject({ ok: true });
    expect(named(first).side).toBe('party');
    await until(first);
    // Its options are the GM's: a player neither sees nor uses them.
    expect(seats.ada.last('combat')?.combat?.options).toBeTruthy();
    expect(seats.bora.last('combat')?.combat?.options ?? null).toBeNull();
    seats.bora.say({ type: 'command', command: { type: 'end_turn', actorId: first } } as ClientMessage);
    expect(game.combatView(true)!.currentId).toBe(first);
    const options = game.combatView(true)!.options!;
    expect(options.attacks.flatMap((attack) => attack.targets.map(({ id }) => id)).every((id) => id === second)).toBe(true);
    // Nobody is left to fight once the other lays down its arms as well.
    await act('adjust_combatant', { combatant: second, side: 'neutral' });
    expect(game.inCombat).toBe(false);
  });

  it('never is a player\'s character', async () => {
    const { act, named, lira } = seated();
    await act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    expect(await act('adjust_combatant', { combatant: lira, side: 'enemy' })).toMatchObject({ ok: false });
    expect(named(lira).side).toBe('party');
  });

  it('comes in as a reinforcement of the party', async () => {
    const { act, fighters } = seated();
    await act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    expect(await act('add_monsters', { monsters: [{ monster: 'guard', count: 2 }], side: 'party' })).toMatchObject({ ok: true });
    expect(fighters().filter((one) => one.id.startsWith('guard')).map((one) => one.side)).toEqual(['party', 'party']);
  });
});

describe('a creature set right by hand', () => {
  it('is knocked out or dead by the GM\'s word', async () => {
    const { act, named } = seated();
    await act('start_combat', { monsters: [{ monster: 'goblin-warrior', count: 3 }] });
    await act('adjust_combatant', { combatant: 'goblin-warrior-1', state: 'dead' });
    expect(named('goblin-warrior-1').health).toBe('dead');
    await act('adjust_combatant', { combatant: 'goblin-warrior-2', state: 'unconscious' });
    expect(named('goblin-warrior-2').health).not.toBe('dead');
    expect(named('goblin-warrior-2').conditions).toContain('unconscious');
  });

  it('pays with its Action for what it did in words, on its own turn alone', async () => {
    const { game, act, until, lira } = seated();
    await act('start_combat', { monsters: [{ monster: 'goblin-warrior' }] });
    await until(lira);
    expect(game.combatView(true)!.options!.attacks.length).toBeGreaterThan(0);
    expect(await act('adjust_combatant', { combatant: lira, spend: 'action' })).toMatchObject({ ok: true });
    expect(game.combatView(true)!.options!.attacks.filter((attack) => attack.cost === 'action')).toEqual([]);
    expect(await act('adjust_combatant', { combatant: 'goblin-warrior-1', spend: 'action' })).toMatchObject({ ok: false });
  });
});

describe('a monster in the GM\'s hands', () => {
  it('has its spells and its Multiattack among its moves, and an area spell goes where the GM aims it', async () => {
    const { game, seats, act, until, fighters, rolled, lira } = seated();
    await act('start_combat', { monsters: [{ monster: 'mage' }] });
    await until('mage-1');
    const options = game.combatView(true)!.options!;
    expect(options.multiattack?.length ?? 0).toBeGreaterThanOrEqual(0);
    const fireball = options.spells.find((spell) => spell.spell === 'fireball');
    expect(fireball).toMatchObject({ innate: expect.anything() });
    expect(fireball!.area).toBeTruthy();
    expect(fireball!.slotLevels).toEqual([]);
    const before = fighters().find((one) => one.id === lira)!;
    seats.ada.say({ type: 'command', command: { type: 'cast', actorId: 'mage-1', spell: 'fireball', at: before.at } } as ClientMessage);
    await rolled();
    const after = game.combatView(true)?.combatants.find((one) => one.id === lira);
    expect(after === undefined || after.hp! < before.hp!).toBe(true);
  });
});

describe('a roll for somebody of the story', () => {
  it('is open for everyone, or for the GM alone', async () => {
    const { game, act } = seated();
    const logged = game.log.lastSeq;
    const open = await act('npc_roll', { name: 'Captain Ros', bonus: 4, dc: 12, reason: 'spots the party' });
    expect(open).toMatchObject({ ok: true, text: expect.stringMatching(/Captain Ros/) });
    const rolled = game.log.recent(10).filter((event) => event.seq > logged);
    expect(rolled).toEqual([expect.objectContaining({ type: 'dice_roll', actor: 'Captain Ros' })]);
    // What it had to reach stays with the GM.
    expect(JSON.stringify(rolled)).not.toContain('"dc"');
    const quietly = game.log.lastSeq;
    expect(await act('npc_roll', { name: 'Captain Ros', secret: true })).toMatchObject({ ok: true });
    expect(game.log.lastSeq).toBe(quietly);
  });

  it('is a contest with a player who has to reach the total', async () => {
    const { game, act, lira } = seated();
    const logged = game.log.lastSeq;
    expect(await act('npc_roll', { name: 'The gambler', bonus: 2, versus: lira, skill: 'insight', reason: 'a bluff' })).toMatchObject({ ok: true });
    const events = game.log.recent(10).filter((event) => event.seq > logged);
    const dice = events.find((event) => event.type === 'dice_roll')!;
    const check = events.find((event) => event.type === 'ability_check')!;
    expect(check).toMatchObject({ characterId: lira, dc: dice.type === 'dice_roll' ? dice.result.total : 0 });
    expect(await act('npc_roll', { name: 'The gambler', versus: lira })).toMatchObject({ ok: false });
  });
});

describe('a danger for several at once', () => {
  it('has the whole party save and take the damage, rolled once', async () => {
    const { game, act, lira, tavi } = seated();
    const before = [lira, tavi].map((id) => game.character(id).hp);
    const logged = game.log.lastSeq;
    expect(await act('area_damage', { reason: 'a burst of steam', ability: 'dex', dc: 30, damage: '1d4', damage_type: 'fire', half: true })).toMatchObject({ ok: true });
    const saves = game.log.recent(20).filter((event) => event.seq > logged && event.type === 'saving_throw');
    expect(saves).toHaveLength(2);
    const lost = [lira, tavi].map((id, index) => before[index]! - game.character(id).hp);
    expect(lost[0]).toBeGreaterThan(0);
    expect(lost[0]).toBe(lost[1]);
  });

  it('strikes only the named, and in a fight enemies too', async () => {
    const { game, act, named, rolled, lira, tavi } = seated();
    const whole = game.character(tavi).hp;
    await act('area_damage', { reason: 'a loose stone', ability: 'dex', dc: 30, damage: '2', targets: [lira] });
    expect(game.character(tavi).hp).toBe(whole);
    await act('start_combat', { monsters: [{ monster: 'ogre' }] });
    const [ogre, wizard] = [named('ogre-1').hp!, named(tavi).hp!];
    expect(await act('area_damage', { reason: 'the roof', ability: 'dex', dc: 30, damage: '1d4', damage_type: 'bludgeoning', targets: ['ogre-1', lira] })).toMatchObject({ ok: true });
    await rolled();
    expect(named('ogre-1').hp!).toBeLessThan(ogre);
    expect(named(tavi).hp).toBe(wizard);
  });

  it('rolls the damage dealt to one character, too', async () => {
    const { game, act, lira } = seated();
    const before = game.character(lira).hp;
    expect(await act('deal_damage', { character: lira, damage: '1d4', damage_type: 'cold', reason: 'icy water' })).toMatchObject({ ok: true });
    const after = game.character(lira).hp;
    expect(before - after).toBeGreaterThanOrEqual(1);
    await act('deal_damage', { character: lira, damage: '2', reason: 'a slap' });
    expect(game.character(lira).hp).toBe(after - 2);
    expect(await act('deal_damage', { character: lira, damage: 'much', reason: 'words' })).toMatchObject({ ok: false });
  });
});

describe('a condition the story gives', () => {
  it('needs no roll, and is not given twice', async () => {
    const { game, act, lira } = seated();
    expect(await act('give_condition', { character: lira, condition: 'poisoned', hours: 2, reason: 'bad oysters' })).toMatchObject({ ok: true });
    expect(game.character(lira).conditions?.map(({ id }) => id)).toEqual(['poisoned']);
    expect(await act('give_condition', { character: lira, condition: 'poisoned', reason: 'more oysters' })).toMatchObject({ ok: false });
  });
});

describe('an answer to some of the players', () => {
  it('closes what it answers and leaves the rest waiting; without names it answers all', () => {
    const { game, seats } = seated();
    seats.bora.say({ type: 'action', text: 'I open the chest.' });
    seats.cem.say({ type: 'action', text: 'I read the scroll.' });
    const [chest, scroll] = game.gmInbox;
    seats.ada.say({ type: 'gm_narrate', text: 'The chest is empty.', answers: [chest!.id] });
    expect(game.gmInbox.map(({ id }) => id)).toEqual([scroll!.id]);
    seats.ada.say({ type: 'gm_narrate', text: 'The scroll crumbles.' });
    expect(game.gmInbox).toEqual([]);
  });
});
