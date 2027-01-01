import { RollExchange, applyCommand, currentId, endEncounter, fixedRng, readyOptions, startEncounter, turnOptions, type Board, type Character, type CombatCommand, type CombatEvent, type Combatant, type Decisions, type Encounter, type Rng, type RollRequest } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { ground, on, terrain, walkTo } from './board-helpers.ts';
import { READY_HEROES, ZONES, act, code, d20s, eventsOf, foe, hero, monster, noDice, pc } from './helpers.ts';

/** The Ready action, at a table that plays with it: one attack or one spell held back until something happens. */

/** A fight on a board in the order the creatures are listed in. */
function drawn(combatants: Combatant[], board: Board = ground(), readyAction = true): Encounter {
  const enc = startEncounter({ zones: ZONES, combatants, board, readyAction }, fixedRng([20, ...Array.from({ length: 30 }, () => 1)])).encounter;
  enc.order = combatants.map((c) => c.id);
  return enc;
}
const rolls = (d20 = 15, other = 3): Rng => d20s(Array.from({ length: 30 }, () => d20), other);
const hold = (actorId: string, when: 'near' | 'attacks' | 'casts', what: Partial<Extract<CombatCommand, { type: 'ready' }>>): CombatCommand => ({ type: 'ready', actorId, when, ...what });
const end = (actorId: string): CombatCommand => ({ type: 'end_turn', actorId });
const stages = (events: readonly CombatEvent[]): string[] => eventsOf(events, 'ready').map((event) => `${event.combatantId} ${event.stage} ${event.name}`);

/** Plays the commands one after another and keeps what the last of them did. */
function play(enc: Encounter, commands: CombatCommand[], dice: () => Rng = rolls): { encounter: Encounter; events: CombatEvent[] } {
  let events: CombatEvent[] = [];
  let now = enc;
  for (const command of commands) ({ encounter: now, events } = act(now, command, dice()));
  return { encounter: now, events };
}

/** As a player at the table meets it: every question about a Reaction gets this answer. */
function answered(enc: Encounter, command: CombatCommand, answer: boolean | undefined, dice: Rng = rolls()) {
  const exchange = new RollExchange();
  const requests: RollRequest[] = [];
  for (;;) {
    const outcome = exchange.run(dice, (request) => answer !== undefined && request.kind === 'reaction', (rng: Rng, decisions: Decisions) => applyCommand(enc, command, rng, decisions));
    if (outcome.done) return { requests, ...outcome.value };
    requests.push(outcome.request);
    exchange.answer(answer!);
  }
}

const lira = (x = 2, y = 2) => on(pc(hero('lira', 5)), x, y);
const caster = (character: Character = hero('tavi', 5)) => on(pc(character), 2, 2);
const ogre = (x: number, y = 2, id = 'o1') => on(monster('ogre', id, 'far'), x, y);
const club = monster('ogre', 'o', 'far').attacks!.find((attack) => attack.kind === 'melee')!.name;

describe('the Ready action', () => {
  it('is there only at a table that plays with it, and takes the action', () => {
    const off = drawn([lira(), ogre(9)], ground(), false);
    expect(turnOptions(off, 'lira').ready).toBeUndefined();
    expect(code(() => act(off, hold('lira', 'near', { weapon: 'greatsword' }), noDice))).toBe('no-ready');

    const enc = drawn([lira(), ogre(9)]);
    expect(turnOptions(enc, 'lira').ready).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'attack', weapon: 'greatsword', melee: true, feet: 5 }), expect.objectContaining({ weapon: 'unarmed' })]));
    const set = act(enc, hold('lira', 'near', { weapon: 'greatsword' }), noDice);
    expect(stages(set.events)).toEqual(['lira set Greatsword']);
    expect(set.encounter.combatants.lira!.turn.actions).toBe(0);
    expect(turnOptions(set.encounter, 'lira').ready).toBeUndefined();
    expect(code(() => act(set.encounter, hold('lira', 'near', { weapon: 'greatsword' }), noDice))).toBe('no-action');
    expect(code(() => act(enc, hold('lira', 'near', { weapon: 'longbow-of-nobody' }), noDice))).toBe('invalid-option');
    expect(readyOptions(enc, enc.combatants.o1!), 'not for monsters').toEqual([]);
  });

  it('strikes an enemy on the step that brings it within reach, once, with the Reaction', () => {
    const { encounter } = play(drawn([lira(), ogre(9)]), [hold('lira', 'near', { weapon: 'greatsword' }), end('lira')]);
    const walk = act(encounter, walkTo('o1', 3, 2), rolls());
    expect(walk.events.map((event) => event.type).slice(0, 3)).toEqual(['move', 'ready', 'attack']);
    expect(eventsOf(walk.events, 'attack')).toEqual([expect.objectContaining({ attackerId: 'lira', targetId: 'o1', attack: 'Greatsword', opportunity: false })]);
    expect(walk.encounter.combatants.lira).toMatchObject({ reactionUsed: true });
    expect(walk.encounter.combatants.lira!.readied).toBeUndefined();
    expect(walk.encounter.combatants.o1!.at).toEqual({ x: 3, y: 2 });
  });

  it('stops a walk when the blow fells the walker', () => {
    const { encounter } = play(drawn([lira(), ogre(9)]), [hold('lira', 'near', { weapon: 'greatsword' }), end('lira')]);
    encounter.combatants.o1!.hp = 1;
    encounter.combatants.o2 = ogre(12, 9, 'o2');
    encounter.order.push('o2');
    const walk = act(encounter, walkTo('o1', 2, 3), rolls());
    expect(walk.encounter.combatants.o1).toMatchObject({ dead: true, at: { x: 3, y: 2 } });
  });

  it('is for who comes, not for who was there, nor for whom the creature walks up to itself', () => {
    const beside = play(drawn([lira(), ogre(3)]), [hold('lira', 'near', { weapon: 'greatsword' }), end('lira')]);
    const stays = act(beside.encounter, walkTo('o1', 3, 3), rolls());
    expect(stages(stays.events)).toEqual([]);
    // Out of reach it draws an Opportunity Attack if any; here the Reaction is kept for the one who comes back.
    beside.encounter.combatants.lira!.settings!.autoOpportunityAttack = false;
    const back = play(beside.encounter, [walkTo('o1', 6, 2), walkTo('o1', 3, 2)]);
    expect(stages(back.events)).toEqual(['lira taken Greatsword']);

    const own = play(drawn([lira(), ogre(8)]), [hold('lira', 'near', { weapon: 'greatsword' }), walkTo('lira', 7, 2), end('lira')]);
    expect(stages(own.events)).toEqual([]);
    expect(own.encounter.combatants.lira!.readied).toMatchObject({ past: ['o1'] });
  });

  it('comes to nothing when its next turn starts', () => {
    const { encounter, events } = play(drawn([lira(), ogre(9)]), [hold('lira', 'near', { weapon: 'greatsword' }), end('lira'), end('o1')]);
    expect(currentId(encounter)).toBe('lira');
    expect(stages(events)).toEqual(['lira lost Greatsword']);
    expect(encounter.combatants.lira!.readied).toBeUndefined();
  });

  it('shoots at an enemy who comes out from behind a wall', () => {
    const walled = terrain([4, 5, 6, 7, 8].map((y) => [7, y, '#'] as [number, number, string]));
    const archer = on(pc(hero('doran', 5)), 2, 6);
    const enc = drawn([archer, ogre(9, 5)], walled);
    const bow = turnOptions(enc, 'doran').ready!.find((option) => option.kind === 'attack' && !option.melee && !option.thrown)!;
    expect(bow).toBeDefined();
    const { encounter } = play(enc, [hold('doran', 'near', { weapon: bow.kind === 'attack' ? bow.weapon : '' }), end('doran')]);
    const shown = act(encounter, walkTo('o1', 9, 1), rolls());
    expect(eventsOf(shown.events, 'attack')).toEqual([expect.objectContaining({ attackerId: 'doran', kind: 'ranged' })]);
  });

  it('answers an attack on a friend after that attack', () => {
    const friend = on(pc(hero('doran', 5)), 4, 2);
    const { encounter } = play(drawn([lira(3, 1), ogre(5), friend]), [hold('lira', 'attacks', { weapon: 'greatsword' }), end('lira')]);
    encounter.combatants.o1!.at = { x: 4, y: 3 };
    encounter.combatants.lira!.at = { x: 3, y: 2 };
    const hit = act(encounter, { type: 'attack', actorId: 'o1', targetId: 'doran', weapon: club }, rolls());
    expect(eventsOf(hit.events, 'attack').map((event) => event.attackerId)).toEqual(['o1', 'lira']);
  });
});

describe('a spell held back with the Ready action', () => {
  const offered = (enc: Encounter, spell: string) => turnOptions(enc, 'tavi').ready!.find((option) => option.kind === 'spell' && option.spell === spell);

  it('costs its slot and its Concentration at once, and is let go at the one who sets it off', () => {
    const enc = drawn([caster(), ogre(9)]);
    expect(offered(enc, 'fireball')).toMatchObject({ level: 3, slotLevels: [3] });
    expect(offered(enc, 'fire-bolt')).toMatchObject({ level: 0, slotLevels: [] });
    for (const not of ['shield', 'misty-step', 'mage-armor']) expect(offered(enc, not), not).toBeUndefined();
    const slots = enc.combatants.tavi!.slots![2]!;
    const set = play(enc, [hold('tavi', 'attacks', { spell: 'fireball' })]);
    expect(set.encounter.combatants.tavi).toMatchObject({ concentration: 'fireball', readied: { spell: 'fireball', level: 3 } });
    expect(set.encounter.combatants.tavi!.slots![2]).toBe(slots - 1);
    expect(eventsOf(set.events, 'damage')).toEqual([]);

    const friend = set.encounter;
    friend.combatants.lira = lira(8, 2);
    friend.order.push('lira');
    const { encounter } = play(friend, [end('tavi')]);
    const blow = act(encounter, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: club }, rolls());
    expect(stages(blow.events)).toEqual(['tavi taken Fireball']);
    expect(eventsOf(blow.events, 'spell')).toEqual([expect.objectContaining({ spell: 'fireball', slotLevel: 3, targets: ['o1'] })]);
    expect(blow.encounter.combatants.tavi!.concentration).toBeUndefined();
    expect(blow.encounter.combatants.tavi!.slots![2], 'paid for once').toBe(slots - 1);
  });

  it('holds on with the spell itself when that takes Concentration', () => {
    // Sleep picks its creatures: the one who sets it off is among them.
    const { encounter } = play(drawn([caster(), ogre(9), ogre(11, 2, 'o2')]), [hold('tavi', 'near', { spell: 'sleep' }), end('tavi')]);
    encounter.combatants.tavi!.readied!.when = 'attacks';
    encounter.combatants.lira = lira(8, 2);
    encounter.order.push('lira');
    const blow = act(encounter, { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: club }, d20s([15, 2, 2, 2, 2], 3));
    expect(eventsOf(blow.events, 'spell')[0]).toMatchObject({ spell: 'sleep', slotLevel: 1, targets: ['o1', 'o2'] });
    expect(blow.encounter.combatants.tavi!.concentration).toBe('sleep');
  });

  it('is lost with the Concentration that holds it, and when its caster lets it go', () => {
    const { encounter } = play(drawn([caster(), ogre(3)]), [hold('tavi', 'casts', { spell: 'fire-bolt' }), end('tavi')]);
    const struck = act(encounter, { type: 'attack', actorId: 'o1', targetId: 'tavi', weapon: club }, d20s([18, 1, 1, 1], 4));
    expect(stages(struck.events)).toEqual(['tavi lost Fire Bolt']);
    expect(struck.encounter.combatants.tavi!.readied).toBeUndefined();

    const dropped = play(drawn([caster(), ogre(3)]), [hold('tavi', 'casts', { spell: 'fire-bolt' }), { type: 'drop_concentration', actorId: 'tavi' }]);
    expect(dropped.encounter.combatants.tavi!.readied).toBeUndefined();
    expect(dropped.encounter.combatants.tavi!.concentration).toBeUndefined();
  });

  it('ends an older spell its caster concentrated on, and leaves nothing behind when the fight ends', () => {
    const enc = drawn([caster(), ogre(3)]);
    enc.combatants.tavi!.concentration = 'web';
    const set = play(enc, [hold('tavi', 'near', { spell: 'fire-bolt' })]);
    expect(eventsOf(set.events, 'concentration')).toEqual([expect.objectContaining({ spell: 'web', kept: false })]);
    const over = endEncounter(set.encounter, 'party').encounter.combatants.tavi!;
    expect(over.readied).toBeUndefined();
    expect(over.concentration).toBeUndefined();
  });

  it('answers an enemy who casts a spell', () => {
    const mage = on(foe(hero('maren', 5)), 9, 2);
    const { encounter } = play(drawn([caster(), mage]), [hold('tavi', 'casts', { spell: 'fire-bolt' }), end('tavi')]);
    const cast = act(encounter, { type: 'cast', actorId: 'maren', spell: 'sacred-flame', targets: ['tavi'] }, rolls());
    expect(eventsOf(cast.events, 'spell').map((event) => `${event.casterId} ${event.spell}`)).toEqual(['maren sacred-flame', 'tavi fire-bolt']);
  });
});

describe('the player who holds something back', () => {
  const ready = () => play(drawn([lira(), ogre(9)]), [hold('lira', 'near', { weapon: 'greatsword' }), end('lira')]).encounter;

  it('is asked when the moment comes, and may let it pass', () => {
    const yes = answered(ready(), walkTo('o1', 3, 2), true);
    expect(yes.requests.map((request) => request.reaction)).toEqual([{ id: 'ready', name: 'Greatsword', when: 'near', by: 'Ogre' }]);
    expect(stages(yes.events)).toEqual(['lira taken Greatsword']);

    const no = answered(ready(), walkTo('o1', 3, 2), false);
    expect(no.requests).toHaveLength(1);
    expect(no.encounter.combatants.lira).toMatchObject({ reactionUsed: false, readied: { weapon: 'greatsword' } });
  });

  it('is told of the friends an area would catch, and nobody is burned in their absence', () => {
    const fire = () => {
      const enc = drawn([caster(), ogre(7), lira(6, 2)]);
      enc.combatants.tavi!.readied = undefined;
      // Friends all around the ogre: no way to aim past them.
      for (const [id, x, y] of [['doran', 9, 3], ['maren', 7, 4]] as const) {
        enc.combatants[id] = on(pc(hero(id, 5)), x, y);
        enc.order.push(id);
      }
      for (const id of ['lira', 'doran', 'maren']) enc.combatants[id]!.settings!.ask = {};
      return play(enc, [hold('tavi', 'attacks', { spell: 'fireball' }), end('tavi')]).encounter;
    };
    const blow: CombatCommand = { type: 'attack', actorId: 'o1', targetId: 'lira', weapon: club };
    const asked = answered(fire(), blow, false).requests.find((request) => request.reaction?.id === 'ready')!;
    expect(asked.reaction).toMatchObject({ name: 'Fireball', slot: 3, when: 'attack' });
    expect(asked.reaction!.caught!.length).toBeGreaterThan(0);
    expect(stages(answered(fire(), blow, undefined).events), 'nobody there to answer').toEqual([]);
  });
});

describe('every spell that can be held back', () => {
  it('is let go without a word from its caster, with each of its choices', () => {
    const bandit = (x: number, y = 2, id = 'o1') => ({ ...on(monster('bandit-captain', id, 'far'), x, y), hp: 400, hpMax: 400 });
    const missed: string[] = [];
    const tried = new Map<string, string>();
    for (const id of [...READY_HEROES, 'tavi-reaver', 'zehra-void', 'tavi-static', 'zehra-frost', 'tavi-undoer', 'kaan-undoer', 'yaren-thorns', 'maren-calm', 'tavi-prism', 'yaren-quake', 'maren-herald'] as const) {
      const member = pc(hero(id, 20));
      const stage = () => {
        const enc = drawn([on(structuredClone(member), 2, 2), bandit(3), on({ ...pc(hero('lira', 5)), id: 'friend' }, 4, 2), bandit(4, 5, 'o2')]);
        const me = enc.combatants[enc.order[0]!]!;
        me.settings = { ...me.settings!, reactions: {} };
        return enc;
      };
      const enc = stage();
      const me = enc.order[0]!;
      for (const option of readyOptions(enc, enc.combatants[me]!)) {
        if (option.kind !== 'spell' || tried.has(option.spell)) continue;
        for (const choice of option.choices ?? [undefined]) {
          const { encounter } = play(stage(), [hold(me, 'attacks', { spell: option.spell, ...(choice !== undefined ? { choice } : {}) }), end(me)], () => rolls(15, 2));
          const blow = act(encounter, { type: 'attack', actorId: 'o1', targetId: 'friend', weapon: 'Scimitar' }, rolls(2, 2));
          tried.set(option.spell, stages(blow.events).join());
          const where = `${option.spell} ${choice ?? ''}`;
          if (stages(blow.events).length !== 1 || !eventsOf(blow.events, 'spell').find((event) => event.spell === option.spell)?.targets.includes('o1')) missed.push(where);
          const caster = blow.encounter.combatants[me]!;
          expect(caster.concentration === undefined || caster.concentration === option.spell, where).toBe(true);
        }
      }
    }
    // (No beast is there to dominate.)
    expect(missed.filter((where) => !where.startsWith('dominate-beast'))).toEqual([]);
    expect(tried.size).toBeGreaterThan(60);
  }, 60_000);
});
