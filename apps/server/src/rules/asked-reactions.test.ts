import { RollExchange, applyCommand, characterCheck, characterView, type Character, type CombatCommand, type Decisions, type Encounter, type Rng, type RollRequest } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { arena, content, d20s, eventsOf, hero, monster, pc, type Step } from './helpers.ts';
import { field, on } from './board-helpers.ts';

/**
 * "Ask me": what the engine uses by itself waits for its player's yes where
 * the player wants to be asked, and the player is asked only about what would
 * really happen.
 */

const asking = (character: Character, ask: NonNullable<Character['settings']>['ask']): Character => ({ ...character, settings: { ...character.settings, ask } });

/** The question the command stops at, if any, and what comes of it with this answer. */
function asked(enc: Encounter, command: CombatCommand, dice: Rng, answer: boolean, attended = true): { requests: RollRequest[]; step: Step } {
  const exchange = new RollExchange();
  const requests: RollRequest[] = [];
  const work = (rng: Rng, decisions: Decisions) => applyCommand(enc, command, rng, decisions);
  // Only what is about a Reaction waits here; dice are rolled at once.
  const waits = (request: RollRequest) => attended && request.kind === 'reaction';
  for (;;) {
    const outcome = exchange.run(dice, waits, work);
    if (outcome.done) return { requests, step: outcome.value };
    requests.push(outcome.request);
    exchange.answer(answer);
  }
}

const club = content.monster('ogre')!.attacks[0]!.name;
const blow: CombatCommand = { type: 'attack', actorId: 'o1', targetId: 'doran', weapon: club };

describe('a Reaction its player wants to be asked about', () => {
  const dodger = (ask: boolean) => arena([monster('ogre', 'o1', 'near'), pc(asking(hero('doran', 5), { autoUncannyDodge: ask }))]);

  it('is used after a yes and kept after a no', () => {
    const yes = asked(dodger(true), blow, d20s([15], 8), true);
    const taken = eventsOf(yes.step.events, 'damage')[0]!;
    expect(yes.requests).toEqual([expect.objectContaining({ kind: 'reaction', characterId: 'doran', reaction: { id: 'autoUncannyDodge', when: 'damage', by: 'Ogre', target: 'Doran', amount: expect.any(Number) } })]);
    expect(taken.adjustments).toEqual(['halved']);
    expect(yes.step.encounter.combatants.doran!.reactionUsed).toBe(true);

    const no = asked(dodger(true), blow, d20s([15], 8), false);
    // What the question said is what the blow would do.
    expect(eventsOf(no.step.events, 'damage')[0]!.amount).toBe(yes.requests[0]!.reaction!.amount);
    expect(no.requests).toHaveLength(1);
    expect(no.step.encounter.combatants.doran!.reactionUsed).toBe(false);
  });

  it('asks nobody who did not want to be asked, and nobody who is not there', () => {
    for (const { requests, step } of [asked(dodger(false), blow, d20s([15], 8), false), asked(dodger(true), blow, d20s([15], 8), false, false)]) {
      expect(requests).toEqual([]);
      expect(step.encounter.combatants.doran!.reactionUsed).toBe(true);
    }
  });

  it('does not ask about what is switched off', () => {
    const enc = dodger(true);
    Object.assign(enc.combatants.doran!.settings!, { autoUncannyDodge: false });
    expect(asked(enc, blow, d20s([15], 8), true).requests).toEqual([]);
  });

  it('says which spell slot Shield would spend, and never what the attack rolled', () => {
    const scimitar: CombatCommand = { type: 'attack', actorId: 'g1', targetId: 'tavi', weapon: 'Scimitar' };
    const enc = () => arena([monster('goblin-warrior', 'g1', 'near'), pc(asking(hero('tavi'), { autoShield: true }))]);
    const yes = asked(enc(), scimitar, d20s([10], 3), true);
    expect(yes.requests.map((request) => request.reaction)).toEqual([{ id: 'autoShield', when: 'hit', by: 'Goblin Warrior', target: 'Tavi', slot: 1 }]);
    expect(yes.requests[0]!.failed).toBeUndefined();
    expect(eventsOf(yes.step.events, 'damage')).toEqual([]);
    const no = asked(enc(), scimitar, d20s([10], 3), false);
    expect(eventsOf(no.step.events, 'damage')).toHaveLength(1);
    expect(no.step.encounter.combatants.tavi!.slots).toEqual(enc().combatants.tavi!.slots);
    // A hit that Shield cannot turn is nothing to ask about.
    expect(asked(enc(), scimitar, d20s([19], 3), true).requests).toEqual([]);
  });

  it('asks before an Opportunity Attack', () => {
    const enc = () => field([on(monster('ogre', 'o1', 'near'), 2, 2), on(pc(asking(hero('lira', 5), { autoOpportunityAttack: true })), 1, 2)]);
    const away: CombatCommand = { type: 'move', actorId: 'o1', to: { x: 6, y: 6 } };
    const yes = asked(enc(), away, d20s([15], 4), true);
    expect(yes.requests.map((request) => request.reaction)).toEqual([{ id: 'autoOpportunityAttack', when: 'leave', by: 'Ogre' }]);
    expect(yes.step.encounter.combatants.lira!.reactionUsed).toBe(true);
    const no = asked(enc(), away, d20s([15], 4), false);
    expect(eventsOf(no.step.events, 'attack')).toEqual([]);
    expect(no.step.encounter.combatants.lira!.reactionUsed).toBe(false);
  });

  it('asks before Indomitable rolls a failed save again', () => {
    const enc = arena([monster('adult-red-dragon', 'm', 'near'), pc(asking(hero('lira', 9), { autoIndomitable: true }))]);
    const breath: CombatCommand = { type: 'special', actorId: 'm', action: 'Fire Breath', targets: ['lira'] };
    const no = asked(enc, breath, d20s([2, 19]), false);
    expect(no.requests.map((request) => request.reaction)).toEqual([{ id: 'autoIndomitable', when: 'failed', target: 'Lira', left: 1, test: { roll: 'save', ability: 'dex', source: 'Fire Breath', total: 3, dc: 21 } }]);
    expect(eventsOf(no.step.events, 'save').at(-1)).toMatchObject({ success: false });
    expect(eventsOf(asked(enc, breath, d20s([2, 19]), true).step.events, 'save').at(-1)).toMatchObject({ success: true });
  });
});

it('tells a player what can be asked about', () => {
  const automatic = characterView(asking(hero('lira', 9), { autoIndomitable: true }), content).automatic;
  expect(automatic).toEqual([
    { id: 'autoOpportunityAttack', on: true, ask: false },
    { id: 'autoTacticalMind', on: true, ask: true },
    { id: 'autoInspiration', on: true },
    { id: 'autoIndomitable', on: true, ask: true },
  ]);
});

it('asks before Tactical Mind spends Second Wind on a check that failed, unless its player wants it unasked', () => {
  const lira = hero('lira', 2);
  const answered = (answer: boolean, character = lira) => {
    const requests: RollRequest[] = [];
    const decisions: Decisions = { ask: (request) => (request.kind === 'reaction' ? (requests.push(request), answer) : true) };
    return { requests, check: characterCheck(character, content, { skill: 'perception', dc: 12 }, d20s([5], 6), decisions) };
  };
  const no = answered(false);
  expect(no.requests).toMatchObject([{ kind: 'reaction', characterId: lira.id, reaction: { id: 'autoTacticalMind', when: 'failed' } }]);
  expect(no.check.extra.some((entry) => entry.label === 'Tactical Mind')).toBe(false);
  expect(no.check.character.resourcesUsed['second-wind'] ?? 0).toBe(0);
  const yes = answered(true);
  expect(yes.check.extra.some((entry) => entry.label === 'Tactical Mind')).toBe(true);
  // Told to use it unasked, nobody is asked.
  expect(answered(false, asking(lira, { autoTacticalMind: false })).requests).toEqual([]);
});
