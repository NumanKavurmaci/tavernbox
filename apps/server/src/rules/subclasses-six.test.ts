import { armorClassOf, characterCheck, characterView, currentId, longRest, shortRest, turnOptions, type Character, type CombatEvent, type Encounter, type Rng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { act, arena, cast, code, content, d20s, eventsOf, featuresOf, foe, hero, hit, ids, knowing, monster, noDice, parts, pc, pit, saveOf, stand, swing, turnOf, use, used, without } from './helpers.ts';

/**
 * The six subclasses of the Player's Handbook that came after the first 43:
 * Oath of Glory, Fey Wanderer, Psi Warrior, Aberrant Sorcery, Path of the
 * World Tree and College of Dance.
 */

const sheetOf = (id: Parameters<typeof hero>[0], level: number) => characterView(hero(id, level), content).sheet;
const endTurn = (enc: Encounter, id: string): Encounter => act(enc, { type: 'end_turn', actorId: id }, noDice).encounter;
/** Everyone ends its turn until it is the creature's turn again: what happened on the way. */
function roundOf(enc: Encounter, id: string, rng: Rng = noDice): { encounter: Encounter; events: CombatEvent[] } {
  let step = act(enc, { type: 'end_turn', actorId: currentId(enc)! }, rng);
  const events = [...step.events];
  for (let guard = 0; guard < 20 && currentId(step.encounter) !== id; guard += 1) {
    step = act(step.encounter, { type: 'end_turn', actorId: currentId(step.encounter)! }, rng);
    events.push(...step.events);
  }
  return { encounter: step.encounter, events };
}
const feature = (enc: Encounter, id: string, name: string) => turnOptions(enc, id).features.find((option) => option.feature === name);

describe('Oath of Glory', () => {
  const me = 'aldric-glory';

  it('Oath of Glory Spells: always prepared, level by level', () => {
    const spells = (level: number): string[] => sheetOf(me, level).spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index);
    expect(spells(3)).toEqual(['guiding-bolt', 'heroism']);
    expect(spells(9)).toEqual(expect.arrayContaining(['enhance-ability', 'magic-weapon', 'haste', 'protection-from-energy']));
    expect(spells(17)).toEqual(expect.arrayContaining(['compulsion', 'freedom-of-movement', 'legend-lore', 'yolandes-regal-presence']));
    expect(sheetOf('aldric', 3).spells.map((spell) => spell.index)).not.toContain('guiding-bolt');
  });

  it('Inspiring Smite: Temporary Hit Points for the party right after a Divine Smite', () => {
    const enc = pit(me, 5, ['lira']);
    // Nothing to answer before the smite.
    expect(featuresOf(enc, me)).not.toContain('inspiring-smite');
    expect(code(() => act(enc, use(me, 'inspiring-smite'), noDice))).toBe('no-smite');
    const smitten = act(enc, hit(me, 'o1', 'longsword', { onHit: { spell: 'divine-smite' } }), d20s([15], 3)).encounter;
    expect(feature(smitten, me, 'inspiring-smite')).toMatchObject({ cost: 'free', targets: [me, 'lira'] });
    // 2d8 (3 + 3) + 5: 11, split evenly, the odd point to the first named.
    const shared = act(smitten, use(me, 'inspiring-smite', { targets: ['lira', me] }), d20s([], 3));
    expect([shared.encounter.combatants['lira']!.tempHp, shared.encounter.combatants[me]!.tempHp]).toEqual([6, 5]);
    expect(shared.encounter.combatants[me]!.resources!['channel-divinity']).toBe(1);
    // Once for each smite; the split can be named.
    expect(code(() => act(shared.encounter, use(me, 'inspiring-smite'), noDice))).toBe('no-smite');
    const named = act(smitten, use(me, 'inspiring-smite', { targets: ['lira', me], amounts: [11, 0] }), d20s([], 3)).encounter;
    expect([named.combatants['lira']!.tempHp, named.combatants[me]!.tempHp]).toEqual([11, 0]);
    // An enemy is nobody's choice.
    expect(code(() => act(smitten, use(me, 'inspiring-smite', { targets: ['o1'] }), noDice))).toBe('invalid-target');
  });

  it('Peerless Athlete: a Bonus Action and Channel Divinity for an hour of Advantage and longer jumps', () => {
    const enc = pit(me, 3);
    expect(feature(enc, me, 'peerless-athlete')).toMatchObject({ cost: 'bonus', uses: 2 });
    const athlete = act(enc, use(me, 'peerless-athlete'), noDice).encounter;
    expect(athlete.combatants[me]).toMatchObject({ resources: { 'channel-divinity': 1 }, turn: { bonusUsed: true } });
    expect(ids(athlete.combatants[me]!.effects)).toContain('peerless-athlete');
    expect(code(() => act(turnOf(endTurn(athlete, me), me), use(me, 'peerless-athlete'), noDice))).toBe('running');
    // Grappled by the ogre, the Paladin wrestles free with Advantage: two d20s.
    const held = structuredClone(athlete);
    stand(held, 'o1', 4, 6);
    held.combatants[me]!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 10 });
    const free = act(held, { type: 'escape', actorId: me }, d20s([3, 12]));
    expect(eventsOf(free.events, 'check')[0]!.roll.advantage).toContain('Peerless Athlete');
    expect(code(() => act(pit('aldric', 3), use('aldric', 'peerless-athlete'), noDice))).toBe('no-feature');
  });

  it('Aura of Alacrity: 10 feet for the Paladin, and for an ally that starts its turn in the aura', () => {
    expect([sheetOf(me, 6).speed, sheetOf(me, 7).speed]).toEqual([sheetOf('aldric', 6).speed, sheetOf('aldric', 7).speed + 10]);
    const enc = pit(me, 7, ['lira']);
    const lira = turnOf(endTurn(enc, me), 'lira');
    expect(ids(lira.combatants['lira']!.effects)).toContain('alacrity');
    expect(lira.combatants['lira']!.turn.movement).toBe(lira.combatants['lira']!.speed + 10);
    // Out of the aura (10 feet at this level) there is nothing to gain; an ogre never gains it.
    const apart = pit(me, 7, ['lira']);
    stand(apart, 'lira', 3, 12);
    expect(ids(turnOf(endTurn(apart, me), 'lira').combatants['lira']!.effects)).not.toContain('alacrity');
    expect(ids(turnOf(endTurn(enc, me), 'o1').combatants['o1']!.effects)).not.toContain('alacrity');
  });

  it('Glorious Defense: Charisma on the Armor Class of whoever is hit within 10 feet, and a blow in return', () => {
    const start = (): Encounter => {
      const enc = pit(me, 15, ['lira']);
      stand(enc, 'o1', 4, 6);
      return turnOf(endTurn(enc, me), 'o1');
    };
    const enc = start();
    const ac = armorClassOf(enc.combatants[me]!);
    const bonus = eventsOf(act(start(), swing(enc, 'o1', me), d20s([2], 3)).events, 'attack')[0]!.roll.modifier;
    // A hit by 2: the Charisma modifier (+3) turns it, and the Paladin strikes back at the ogre next to it.
    const turned = act(enc, swing(enc, 'o1', me), d20s([ac + 2 - bonus, 15], 3));
    expect(eventsOf(turned.events, 'attack').map((event) => [event.attackerId, event.hit])).toEqual([['o1', false], [me, true]]);
    expect(used(turned)).toContain('glorious-defense');
    expect(turned.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'glorious-defense': 2 } });
    // A hit by 3 is beyond it, and nothing is spent.
    const through = act(enc, swing(enc, 'o1', me), d20s([ac + 3 - bonus], 3));
    expect([eventsOf(through.events, 'attack')[0]!.hit, through.encounter.combatants[me]!.resources!['glorious-defense']]).toEqual([true, 3]);
    // A friend within 10 feet is shielded the same way; switched off, the hit stands.
    const friend = armorClassOf(enc.combatants['lira']!);
    const kept = act(enc, swing(enc, 'o1', 'lira'), d20s([friend + 1 - bonus, 15], 3));
    expect([eventsOf(kept.events, 'attack')[0]!.hit, used(kept)]).toEqual([false, ['glorious-defense']]);
    const off = without(enc, me, 'glorious-defense');
    expect(eventsOf(act(off, swing(off, 'o1', me), d20s([ac + 2 - bonus], 3)).events, 'attack')[0]!.hit).toBe(true);
  });

  it('Living Legend: a missed weapon attack hits once a turn, and a failed save is rolled again', () => {
    const enc = pit(me, 20);
    enc.combatants['o1']!.ac = 30;
    expect(feature(enc, me, 'living-legend')).toMatchObject({ cost: 'bonus', uses: 1 });
    const legend = act(enc, use(me, 'living-legend'), noDice).encounter;
    expect(ids(legend.combatants[me]!.effects)).toContain('living-legend');
    expect(legend.combatants[me]!.resources!['living-legend']).toBe(0);
    // The first miss of the turn hits; the second stays a miss.
    const first = act(legend, hit(me, 'o1', 'longsword'), d20s([2], 3));
    expect([eventsOf(first.events, 'attack')[0]!.hit, used(first)]).toEqual([true, ['unerring-strike']]);
    const second = act(first.encounter, hit(me, 'o1', 'longsword'), d20s([2], 3));
    expect(eventsOf(second.events, 'attack')[0]!.hit).toBe(false);
    // A failed save costs the Reaction and is rolled again: a 2, then a 19, against an enemy Wizard's Hold Person.
    const duel = arena([pc(hero(me, 20)), foe(knowing(hero('tavi', 5), 'hold-person'), 'near')]);
    const brave = turnOf(endTurn(act(duel, use(me, 'living-legend'), noDice).encounter, me), 'tavi');
    const held = act(brave, cast('tavi', 'hold-person', { targets: [me] }), d20s([2, 19], 3));
    expect(eventsOf(held.events, 'save').map((event) => event.success)).toEqual([false, true]);
    expect([used(held), held.encounter.combatants[me]!.reactionUsed, ids(held.encounter.combatants[me]!.conditions)]).toEqual([['living-legend'], true, []]);
    // A spent use comes back for a level 5 slot.
    const again = structuredClone(legend);
    again.combatants[me]!.effects = again.combatants[me]!.effects.filter((state) => state.id !== 'living-legend');
    const bought = act(turnOf(endTurn(again, me), me), use(me, 'living-legend'), noDice).encounter;
    expect(bought.combatants[me]!.slots![4]).toBe(legend.combatants[me]!.slots![4]! - 1);
    expect(code(() => act(pit(me, 19), use(me, 'living-legend'), noDice))).toBe('no-feature');
  });
});

describe('Fey Wanderer', () => {
  const me = 'nira-fey';

  it('Dreadful Strikes: Psychic damage on a weapon hit, once a turn for each creature', () => {
    const enc = pit(me, 5);
    const first = act(enc, hit(me, 'o1', 'longbow'), d20s([15], 3));
    expect(parts(first)).toEqual(expect.arrayContaining(['Dreadful Strikes 1d4 psychic']));
    // The same ogre again this turn: nothing more. The other ogre: its own die.
    const second = act(first.encounter, hit(me, 'o1', 'longbow'), d20s([15], 3));
    expect(parts(second).join()).not.toContain('Dreadful Strikes');
    const other = act(first.encounter, hit(me, 'o2', 'longbow'), d20s([15], 3));
    expect(parts(other)).toEqual(expect.arrayContaining(['Dreadful Strikes 1d4 psychic']));
    // A d6 from level 11; a Hunter has none of it.
    expect(parts(act(pit(me, 11), hit(me, 'o1', 'longbow'), d20s([15], 3)))).toEqual(expect.arrayContaining(['Dreadful Strikes 1d6 psychic']));
    expect(parts(act(pit('nira', 5), hit('nira', 'o1', 'longbow'), d20s([15], 3))).join()).not.toContain('Dreadful Strikes');
    // On the next turn the ogre can be struck so again.
    const later = turnOf(endTurn(second.encounter, me), me);
    expect(parts(act(later, hit(me, 'o1', 'longbow'), d20s([15], 3)))).toEqual(expect.arrayContaining(['Dreadful Strikes 1d4 psychic']));
  });

  it('Fey Wanderer Spells and Otherworldly Glamour: spells of the Feywild, Wisdom on Charisma checks, a skill', () => {
    const spells = (level: number): string[] => sheetOf(me, level).spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index);
    expect([spells(3), spells(9)]).toEqual([['charm-person'], ['charm-person', 'misty-step', 'summon-fey']]);
    expect(spells(17)).toEqual(expect.arrayContaining(['dimension-door', 'mislead']));
    const plain = sheetOf('nira', 3);
    const fey = sheetOf(me, 3);
    // Wisdom +3 on every Charisma skill, and proficiency in Persuasion on top.
    expect(fey.skills.deception - plain.skills.deception).toBe(fey.abilityModifiers.wis);
    expect(fey.skills.intimidation - plain.skills.intimidation).toBe(fey.abilityModifiers.wis);
    expect(fey.skills.persuasion - plain.skills.persuasion).toBe(fey.abilityModifiers.wis + fey.proficiencyBonus);
    expect(fey.skillProficiencies).toContain('persuasion');
    expect(fey.skills.stealth).toBe(plain.skills.stealth);
    expect(sheetOf(me, 2).skills.deception).toBe(sheetOf('nira', 2).skills.deception);
  });

  it('Beguiling Twist: Advantage against charm and fear, and a save made turns the magic on an enemy', () => {
    expect(sheetOf(me, 7).conditionSaveAdvantage).toEqual(expect.arrayContaining(['charmed', 'frightened']));
    expect(sheetOf(me, 6).conditionSaveAdvantage).not.toContain('charmed');
    // An enemy Wizard casts Charm Person. The Ranger saves (two d20s), and the ogre next in line saves or is Frightened.
    const duel = (): Encounter => arena([pc(hero(me, 7)), foe(knowing(hero('tavi', 5), 'charm-person'), 'near'), monster('ogre', 'o1', 'near')]);
    const enc = turnOf(endTurn(duel(), me), 'tavi');
    const twisted = act(enc, cast('tavi', 'charm-person', { targets: [me] }), d20s([18, 4, 2], 3));
    expect(saveOf(twisted)).toMatchObject({ combatantId: me, success: true });
    expect(eventsOf(twisted.events, 'save')[0]!.roll!.advantage).toContain('Beguiling Twist');
    expect(used(twisted)).toContain('beguiling-twist');
    const victim = eventsOf(twisted.events, 'feature').find((event) => event.feature === 'beguiling-twist')!.targets[0]!;
    expect(ids(twisted.encounter.combatants[victim]!.conditions)).toContain('frightened');
    expect(twisted.encounter.combatants[me]!.reactionUsed).toBe(true);
    // Switched off, or with the Reaction spent, nothing follows.
    const off = without(enc, me, 'beguiling-twist');
    expect(used(act(off, cast('tavi', 'charm-person', { targets: [me] }), d20s([18, 4, 2], 3)))).not.toContain('beguiling-twist');
    const spent = structuredClone(enc);
    spent.combatants[me]!.reactionUsed = true;
    expect(used(act(spent, cast('tavi', 'charm-person', { targets: [me] }), d20s([18, 4, 2], 3)))).not.toContain('beguiling-twist');
  });

  it('Fey Reinforcements: Summon Fey once a day without a slot and without Concentration', () => {
    const fey = (level: number) => sheetOf(me, level).spells.find((spell) => spell.index === 'summon-fey');
    expect([fey(9)?.freeCast, fey(9)?.freeUnbound, fey(11)?.freeCast, fey(11)?.freeUnbound]).toEqual([undefined, undefined, 'fey-reinforcements', true]);
    expect([sheetOf(me, 9).resourcesMax['fey-reinforcements'], sheetOf(me, 11).resourcesMax['fey-reinforcements']]).toEqual([undefined, 1]);
    const enc = pit(me, 11);
    const called = act(enc, cast(me, 'summon-fey', { free: true, at: { x: 2, y: 4 } }), d20s([10], 3)).encounter;
    expect(called.combatants[me]).toMatchObject({ resources: { 'fey-reinforcements': 0 } });
    expect(called.combatants[me]!.concentration).toBeUndefined();
    expect(called.combatants[me]!.slots).toEqual(enc.combatants[me]!.slots);
    expect(code(() => act(turnOf(endTurn(called, me), me), cast(me, 'summon-fey', { free: true, at: { x: 2, y: 3 } }), d20s([10], 3)))).toBe('no-uses');
  });

  it('Misty Wanderer: Misty Step without a slot, with a willing creature that stood within 5 feet', () => {
    expect([sheetOf(me, 14).resourcesMax['misty-wanderer'], sheetOf(me, 15).resourcesMax['misty-wanderer']]).toEqual([undefined, 3]);
    const enc = pit(me, 15, ['lira']);
    expect(turnOptions(enc, me).spells.find((spell) => spell.spell === 'misty-step')).toMatchObject({ free: true, guests: ['lira'] });
    const stepped = act(enc, cast(me, 'misty-step', { free: true, targets: ['lira'], at: { x: 3, y: 1 } }), noDice).encounter;
    expect(stepped.combatants[me]).toMatchObject({ at: { x: 3, y: 1 }, resources: { 'misty-wanderer': 2 } });
    const guest = stepped.combatants['lira']!.at!;
    expect(Math.max(Math.abs(guest.x - 3), Math.abs(guest.y - 1))).toBe(1);
    // An ogre is not willing, and a friend 10 feet off is too far.
    expect(code(() => act(enc, cast(me, 'misty-step', { free: true, targets: ['o1'], at: { x: 3, y: 1 } }), noDice))).toBe('invalid-target');
    const apart = pit(me, 15, ['lira']);
    stand(apart, 'lira', 3, 9);
    expect(code(() => act(apart, cast(me, 'misty-step', { free: true, targets: ['lira'], at: { x: 3, y: 1 } }), noDice))).toBe('invalid-target');
    // Before level 15 nobody comes along.
    const young = pit(me, 5, ['lira']);
    const alone = act(young, cast(me, 'misty-step', { targets: ['lira'], at: { x: 3, y: 1 } }), noDice).encounter;
    expect(alone.combatants['lira']!.at).toEqual(young.combatants['lira']!.at);
  });
});

describe('Psi Warrior', () => {
  const me = 'lira-psi';
  const close = (level: number, others: Parameters<typeof pit>[2] = []): Encounter => {
    const enc = pit(me, level, others);
    stand(enc, 'o1', 4, 6);
    return enc;
  };

  it('Psionic Power: Psionic Energy Dice by level, one back on a Short Rest, all on a Long Rest', () => {
    expect([3, 5, 9, 11, 13, 17].map((level) => [sheetOf(me, level).resourcesMax['psionic-dice'], sheetOf(me, level).psionicDie])).toEqual([[4, 6], [6, 8], [8, 8], [8, 10], [10, 10], [12, 12]]);
    const spent: Character = { ...hero(me, 5), resourcesUsed: { 'psionic-dice': 4 } };
    expect(shortRest(spent, content, noDice).resourcesRecovered).toEqual({ 'psionic-dice': 1 });
    expect(longRest(spent, content).character.resourcesUsed['psionic-dice'] ?? 0).toBe(0);
    // Psi-Bolstered Knack is the Soulknife's: a failed check of a Psi Warrior takes no die.
    const check = characterCheck(spent, content, { skill: 'athletics', dc: 30 }, d20s([2], 3));
    expect(check.character.resourcesUsed['psionic-dice']).toBe(4);
  });

  it('Psionic Strike: a die of Force damage after a weapon hit, once a turn', () => {
    const enc = close(5);
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'greatsword')).toMatchObject({ psionic: ['strike'] });
    const struck = act(enc, hit(me, 'o1', 'greatsword', { psionic: 'strike' }), d20s([15], 3));
    expect(used(struck)).toContain('psionic-strike');
    // A d8 showing 3 with Intelligence -1: 2 Force damage, as an entry of its own.
    const force = eventsOf(struck.events, 'damage').find((event) => event.source === 'Psionic Strike')!;
    expect([force.parts.map((part) => `${part.dice} ${part.type}`), force.amount]).toEqual([['1d8-1 force'], 2]);
    expect(struck.encounter.combatants[me]!.resources!['psionic-dice']).toBe(5);
    // Not twice in a turn, not on a miss (the die is kept), not without dice.
    expect(code(() => act(struck.encounter, hit(me, 'o1', 'greatsword', { psionic: 'strike' }), d20s([15], 3)))).toBe('once-per-turn');
    const missed = act(enc, hit(me, 'o1', 'greatsword', { psionic: 'strike' }), d20s([1], 3));
    expect([used(missed), missed.encounter.combatants[me]!.resources!['psionic-dice']]).toEqual([[], 6]);
    const again = act(missed.encounter, hit(me, 'o1', 'greatsword', { psionic: 'strike' }), d20s([15], 3));
    expect(used(again)).toContain('psionic-strike');
    const dry = structuredClone(enc);
    dry.combatants[me]!.resources!['psionic-dice'] = 0;
    expect(code(() => act(dry, hit(me, 'o1', 'greatsword', { psionic: 'strike' }), d20s([15], 3)))).toBe('no-uses');
    expect(code(() => act(pit('lira', 5), hit('lira', 'o1', 'greatsword', { psionic: 'strike' }), d20s([15], 3)))).toBe('no-feature');
  });

  it('Protective Field: a die and Intelligence off the damage of anyone within 30 feet, for a Reaction', () => {
    const enc = turnOf(endTurn(close(5, ['aldric']), me), 'o1');
    const plain = act(without(enc, me, 'protective-field'), swing(enc, 'o1', 'aldric'), d20s([19], 3));
    const shielded = act(enc, swing(enc, 'o1', 'aldric'), d20s([19], 3));
    // A d8 showing 3 with Intelligence -1: 2 less.
    const [before, after] = [plain, shielded].map((step) => eventsOf(step.events, 'damage')[0]!);
    expect(before!.amount - after!.amount).toBe(2);
    expect([after!.soaks, used(shielded)]).toEqual([['Protective Field'], ['protective-field']]);
    expect(shielded.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'psionic-dice': 5 } });
    // The Reaction is one: the second blow of the round lands whole.
    const spentReaction = structuredClone(enc);
    spentReaction.combatants[me]!.reactionUsed = true;
    expect(used(act(spentReaction, swing(enc, 'o1', me), d20s([19], 3)))).toEqual([]);
    // Farther than 30 feet nothing is taken off.
    const far = structuredClone(enc);
    stand(far, 'aldric', 12, 6);
    stand(far, 'o1', 11, 6);
    expect(used(act(far, swing(far, 'o1', 'aldric'), d20s([19], 3)))).toEqual([]);
  });

  it('Telekinetic Movement: a willing creature set down up to 30 feet away, once a Short Rest or for a die', () => {
    const enc = close(3, ['aldric']);
    expect(feature(enc, me, 'telekinetic-movement')).toMatchObject({ cost: 'action', targets: ['aldric'] });
    const from = enc.combatants['aldric']!.at!;
    const moved = act(enc, use(me, 'telekinetic-movement', { targets: ['aldric'], at: { x: from.x, y: from.y - 5 } }), noDice);
    expect(moved.encounter.combatants['aldric']!.at).toEqual({ x: from.x, y: from.y - 5 });
    expect(moved.encounter.combatants[me]).toMatchObject({ turn: { actionTaken: true }, resources: { 'telekinetic-movement': 0, 'psionic-dice': 4 } });
    // 35 feet is too far; an ogre is not willing; the next use costs a die.
    expect(code(() => act(enc, use(me, 'telekinetic-movement', { targets: ['aldric'], at: { x: from.x, y: from.y + 7 } }), noDice))).not.toBeUndefined();
    expect(code(() => act(enc, use(me, 'telekinetic-movement', { targets: ['o1'], at: { x: 6, y: 3 } }), noDice))).toBe('invalid-target');
    const next = turnOf(endTurn(moved.encounter, me), me);
    const bought = act(next, use(me, 'telekinetic-movement', { targets: ['aldric'], at: from }), noDice).encounter;
    expect(bought.combatants[me]!.resources).toMatchObject({ 'telekinetic-movement': 0, 'psionic-dice': 3 });
    expect(shortRest({ ...hero(me, 3), resourcesUsed: { 'telekinetic-movement': 1 } }, content, noDice).resourcesRecovered).toEqual({ 'telekinetic-movement': 1 });
  });

  it('Telekinetic Adept: Psi-Powered Leap flies at twice the Speed, Telekinetic Thrust knocks down or shoves', () => {
    const enc = close(7);
    stand(enc, 'o2', 12, 12);
    const speed = enc.combatants[me]!.speed;
    const leapt = act(enc, use(me, 'psi-powered-leap'), noDice).encounter;
    expect(ids(leapt.combatants[me]!.effects)).toContain('psi-leap');
    expect(leapt.combatants[me]).toMatchObject({ turn: { bonusUsed: true, movement: speed * 2 }, resources: { 'psi-powered-leap': 0, 'psionic-dice': 6 } });
    // The flight ends with the turn; a second leap costs a die.
    const landed = turnOf(endTurn(leapt, me), me);
    expect(ids(landed.combatants[me]!.effects)).not.toContain('psi-leap');
    expect(act(landed, use(me, 'psi-powered-leap'), noDice).encounter.combatants[me]!.resources!['psionic-dice']).toBe(5);
    expect(code(() => act(close(6), use(me, 'psi-powered-leap'), noDice))).toBe('no-feature');
    // Telekinetic Thrust: the ogre fails its Strength save (a 2) and falls Prone, or is moved 10 feet.
    expect(turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'greatsword')!.psionic).toEqual(['strike', 'prone', 'push']);
    const felled = act(enc, hit(me, 'o1', 'greatsword', { psionic: 'prone' }), d20s([15, 2], 3));
    expect(ids(felled.encounter.combatants['o1']!.conditions)).toContain('prone');
    const pushed = act(enc, hit(me, 'o1', 'greatsword', { psionic: 'push' }), d20s([15, 2], 3));
    expect(eventsOf(pushed.events, 'move').find((event) => event.combatantId === 'o1')).toMatchObject({ by: 'Telekinetic Thrust' });
    expect(pushed.encounter.combatants['o1']!.at!.x).toBe(6);
    // A save made (a 19): the Force damage stays, the ogre too.
    const stood = act(enc, hit(me, 'o1', 'greatsword', { psionic: 'prone' }), d20s([15, 19], 3));
    expect([ids(stood.encounter.combatants['o1']!.conditions), used(stood)]).toEqual([[], ['psionic-strike']]);
    expect(code(() => act(close(5), hit(me, 'o1', 'greatsword', { psionic: 'prone' }), d20s([15, 2], 3)))).toBe('no-feature');
  });

  it("Guarded Mind: Resistance to Psychic damage, and a die ends Charmed or Frightened at the turn's start", () => {
    expect([sheetOf(me, 9).resistances, sheetOf(me, 10).resistances]).toEqual([[], ['psychic']]);
    const enc = close(10, ['aldric']);
    enc.combatants[me]!.conditions.push({ id: 'frightened', source: 'test', sourceId: 'o1' }, { id: 'charmed', source: 'test', sourceId: 'o2' });
    const round = roundOf(enc, me);
    expect(used(round)).toEqual(['psi-guarded-mind']);
    expect([ids(round.encounter.combatants[me]!.conditions), round.encounter.combatants[me]!.resources!['psionic-dice']]).toEqual([[], 7]);
    // Switched off the fear stays; the Mage Slayer feat of the same name is another thing.
    const off = without(enc, me, 'psi-guarded-mind');
    const kept = roundOf(off, me);
    expect([used(kept), ids(kept.encounter.combatants[me]!.conditions)]).toEqual([[], ['frightened', 'charmed']]);
    expect(characterView(hero(me, 10), content).automatic.map((entry) => entry.id)).toEqual(expect.arrayContaining(['protective-field', 'psi-guarded-mind']));
    expect(sheetOf(me, 10).resourcesMax['guarded-mind']).toBeUndefined();
  });

  it('Bulwark of Force: Half Cover for chosen creatures within 30 feet for a minute', () => {
    const enc = close(15, ['aldric']);
    expect(feature(enc, me, 'bulwark-of-force')).toMatchObject({ cost: 'bonus', uses: 1 });
    const bare = turnOf(endTurn(enc, me), 'o1');
    const ac = armorClassOf(bare.combatants['aldric']!);
    const bonus = eventsOf(act(bare, swing(bare, 'o1', 'aldric'), d20s([2], 3)).events, 'attack')[0]!.roll.modifier;
    const shield = act(enc, use(me, 'bulwark-of-force', { targets: ['aldric'] }), noDice).encounter;
    expect(ids(shield.combatants['aldric']!.effects)).toContain('bulwark-of-force');
    const guarded = turnOf(endTurn(shield, me), 'o1');
    // A roll that met the Armor Class exactly now misses by the 2 of Half Cover.
    const roll = ac - bonus;
    expect(eventsOf(act(without(bare, me, 'protective-field'), swing(bare, 'o1', 'aldric'), d20s([roll], 3)).events, 'attack')[0]!.hit).toBe(true);
    expect(eventsOf(act(guarded, swing(guarded, 'o1', 'aldric'), d20s([roll + 1], 3)).events, 'attack')[0]!.hit).toBe(false);
    // Intelligence -1 shields one creature; a second name is one too many.
    expect(code(() => act(enc, use(me, 'bulwark-of-force', { targets: ['aldric', me] }), noDice))).toBe('too-many-targets');
    expect(code(() => act(enc, use(me, 'bulwark-of-force', { targets: ['o1'] }), noDice))).toBe('invalid-target');
    // The second use costs a Psionic Energy Die and moves the shield.
    const moved = act(turnOf(endTurn(shield, me), me), use(me, 'bulwark-of-force'), noDice).encounter;
    expect([ids(moved.combatants['aldric']!.effects).includes('bulwark-of-force'), ids(moved.combatants[me]!.effects).includes('bulwark-of-force')]).toEqual([false, true]);
    expect(moved.combatants[me]!.resources!['psionic-dice']).toBe(shield.combatants[me]!.resources!['psionic-dice']! - 1);
  });

  it('Telekinetic Master: Telekinesis once a day without a slot, and a weapon attack as a Bonus Action while it lasts', () => {
    const known = (level: number) => sheetOf(me, level).spells.find((spell) => spell.index === 'telekinesis');
    expect([known(17), known(18)?.freeCast, sheetOf(me, 18).resourcesMax['telekinetic-master']]).toEqual([undefined, 'telekinetic-master', 1]);
    const enc = close(18);
    expect(code(() => act(enc, hit(me, 'o1', 'greatsword', { telekinetic: true }), d20s([15], 3)))).not.toBeUndefined();
    const lifted = act(enc, cast(me, 'telekinesis', { free: true, targets: ['o2'] }), d20s([10, 2], 3)).encounter;
    expect(lifted.combatants[me]).toMatchObject({ concentration: 'telekinesis', resources: { 'telekinetic-master': 0 } });
    expect(turnOptions(lifted, me).attacks.find((attack) => attack.weapon === 'greatsword' && attack.telekinetic)).toMatchObject({ cost: 'bonus' });
    const struck = act(lifted, hit(me, 'o1', 'greatsword', { telekinetic: true }), d20s([15], 3));
    expect(used(struck)).toContain('telekinetic-master');
    expect(struck.encounter.combatants[me]!.turn.bonusUsed).toBe(true);
    expect(code(() => act(struck.encounter, hit(me, 'o1', 'greatsword', { telekinetic: true }), d20s([15], 3)))).not.toBeUndefined();
    // Cast again the same day: a Psionic Energy Die pays.
    const again = close(18);
    again.combatants[me]!.resources!['telekinetic-master'] = 0;
    expect(turnOptions(again, me).spells.find((spell) => spell.spell === 'telekinesis')).toMatchObject({ free: true });
    expect(act(again, cast(me, 'telekinesis', { free: true, targets: ['o2'] }), d20s([10, 2], 3)).encounter.combatants[me]!.resources!['psionic-dice']).toBe(11);
    again.combatants[me]!.resources!['psionic-dice'] = 0;
    expect(code(() => act(again, cast(me, 'telekinesis', { free: true, targets: ['o2'] }), d20s([10, 2], 3)))).toBe('no-uses');
  });
});

describe('Aberrant Sorcery', () => {
  const me = 'kaan-aberrant';

  it('Psionic Spells: always prepared, with Mind Sliver from the start', () => {
    const spells = (level: number): string[] => sheetOf(me, level).spells.filter((spell) => spell.source === 'subclass').map((spell) => spell.index);
    expect(spells(3)).toEqual(['arms-of-hadar', 'calm-emotions', 'detect-thoughts', 'dissonant-whispers', 'mind-sliver']);
    expect(spells(9)).toEqual(expect.arrayContaining(['hunger-of-hadar', 'sending', 'black-tentacles', 'summon-aberration', 'telepathic-bond', 'telekinesis']));
    expect(sheetOf('kaan', 3).spells.map((spell) => spell.index)).not.toContain('arms-of-hadar');
  });

  it('Psionic Sorcery: a Psionic Spell for Sorcery Points equal to its level, with nothing to counter', () => {
    const enc = pit(me, 6);
    expect(turnOptions(enc, me).spells.find((spell) => spell.spell === 'dissonant-whispers')).toMatchObject({ points: 1 });
    expect(turnOptions(enc, me).spells.find((spell) => spell.spell === 'hunger-of-hadar')).toMatchObject({ points: 3 });
    const whispered = act(enc, cast(me, 'dissonant-whispers', { targets: ['o1'], pay: 'points' }), d20s([2], 3));
    expect(used(whispered)).toContain('psionic-sorcery');
    expect(whispered.encounter.combatants[me]).toMatchObject({ resources: { 'sorcery-points': 5 }, slots: enc.combatants[me]!.slots });
    // A spell of the class list, a cantrip, or a caster without the points: no.
    expect(code(() => act(enc, cast(me, 'mind-sliver', { targets: ['o1'], pay: 'points' }), d20s([2], 3)))).not.toBeUndefined();
    const poor = structuredClone(enc);
    poor.combatants[me]!.resources!['sorcery-points'] = 0;
    expect(code(() => act(poor, cast(me, 'dissonant-whispers', { targets: ['o1'], pay: 'points' }), d20s([2], 3)))).toBe('no-uses');
    expect(turnOptions(poor, me).spells.find((spell) => spell.spell === 'dissonant-whispers')!.points).toBeUndefined();
    expect(code(() => act(pit(me, 5), cast(me, 'dissonant-whispers', { targets: ['o1'], pay: 'points' }), d20s([2], 3)))).not.toBeUndefined();
    // An enemy Wizard with Counterspell has nothing to answer: no words, no gestures.
    const duel = arena([pc(hero(me, 6)), foe(knowing(hero('tavi', 5), 'counterspell'), 'near')]);
    const quiet = act(duel, cast(me, 'calm-emotions', { targets: ['tavi'], pay: 'points' }), d20s([2, 2, 2], 3));
    expect(eventsOf(quiet.events, 'spell').map((event) => event.spell)).toEqual(['calm-emotions']);
    const loud = act(duel, cast(me, 'calm-emotions', { targets: ['tavi'] }), d20s([2, 2, 2], 3));
    expect(eventsOf(loud.events, 'spell').map((event) => event.spell)).toContain('counterspell');
  });

  it('Psychic Defenses: Resistance to Psychic damage, Advantage against charm and fear', () => {
    expect([sheetOf(me, 5).resistances, sheetOf(me, 6).resistances]).toEqual([[], ['psychic']]);
    expect(sheetOf(me, 6).conditionSaveAdvantage).toEqual(expect.arrayContaining(['charmed', 'frightened']));
    const duel = arena([pc(hero(me, 6)), foe(knowing(hero('tavi', 5), 'charm-person'), 'near')]);
    const charmed = act(turnOf(endTurn(duel, me), 'tavi'), cast('tavi', 'charm-person', { targets: [me] }), d20s([3, 17], 3));
    expect(saveOf(charmed).roll).toMatchObject({ mode: 'advantage', natural: 17 });
  });

  it('Revelation in Flesh: a Bonus Action and a Sorcery Point for each gift of the body, for ten minutes', () => {
    const enc = pit(me, 14);
    expect(feature(enc, me, 'revelation-in-flesh')).toMatchObject({ cost: 'bonus', choices: ['fly', 'swim', 'see', 'worm'] });
    const speed = enc.combatants[me]!.speed;
    const changed = act(enc, use(me, 'revelation-in-flesh', { choice: 'fly,worm' }), noDice).encounter;
    expect(changed.combatants[me]).toMatchObject({ resources: { 'sorcery-points': 12 }, turn: { bonusUsed: true } });
    expect(changed.combatants[me]!.effects.find((state) => state.id === 'revelation-in-flesh')).toMatchObject({ choice: 'fly,worm' });
    expect(changed.combatants[me]!.turn.movement).toBe(speed);
    // Wormlike Movement: out of a Grapple for 5 feet of movement, with no roll and no action.
    const held = structuredClone(changed);
    stand(held, 'o1', 4, 6);
    held.combatants[me]!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 30 });
    const slipped = act(held, { type: 'escape', actorId: me }, noDice);
    expect([ids(slipped.encounter.combatants[me]!.conditions), slipped.encounter.combatants[me]!.turn.actionTaken, eventsOf(slipped.events, 'check')]).toEqual([[], false, []]);
    // See Invisibility: an Invisible ogre within 60 feet is attacked without Disadvantage.
    const hidden = structuredClone(enc);
    hidden.combatants['o1']!.conditions.push({ id: 'invisible', source: 'test' });
    const blind = act(hidden, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([10, 10], 3));
    const seeing = act(act(hidden, use(me, 'revelation-in-flesh', { choice: 'see' }), noDice).encounter, cast(me, 'fire-bolt', { targets: ['o1'] }), d20s([10, 10], 3));
    expect([eventsOf(blind.events, 'attack')[0]!.roll.mode, eventsOf(seeing.events, 'attack')[0]!.roll.mode]).toEqual(['disadvantage', 'normal']);
    // A word that is no gift, more gifts than points, a Sorcerer too young.
    expect(code(() => act(enc, use(me, 'revelation-in-flesh', { choice: 'gills' }), noDice))).toBe('invalid-choice');
    const poor = structuredClone(enc);
    poor.combatants[me]!.resources!['sorcery-points'] = 1;
    expect(code(() => act(poor, use(me, 'revelation-in-flesh', { choice: 'fly,swim' }), noDice))).toBe('no-uses');
    expect(code(() => act(pit(me, 13), use(me, 'revelation-in-flesh', { choice: 'fly' }), noDice))).toBe('no-feature');
  });

  it('Warping Implosion: a teleport of 120 feet that drags what stood near the place it left', () => {
    const enc = pit(me, 18);
    expect(feature(enc, me, 'warping-implosion')).toMatchObject({ cost: 'action', uses: 1 });
    // The first ogre fails its Strength save (a 2), the second makes it (a 19): 3d10 showing 3s is 9, and 4.
    const gone = act(enc, use(me, 'warping-implosion', { at: { x: 3, y: 0 } }), d20s([2, 19], 3));
    expect(gone.encounter.combatants[me]).toMatchObject({ at: { x: 3, y: 0 }, resources: { 'warping-implosion': 0 } });
    expect(eventsOf(gone.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 9], ['o2', 4]]);
    expect(eventsOf(gone.events, 'move').filter((event) => event.how === 'pull').map((event) => [event.combatantId, event.by])).toEqual([['o1', 'Warping Implosion']]);
    expect(gone.encounter.combatants['o2']!.at).toEqual(enc.combatants['o2']!.at);
    // Farther than 120 feet is too far; the second use of the day costs 5 Sorcery Points.
    expect(code(() => act(enc, use(me, 'warping-implosion'), noDice))).toBe('no-aim');
    const next = turnOf(endTurn(gone.encounter, me), me);
    // The Large ogre was dragged over the very square he had left, and no further.
    expect([enc.combatants[me]!.at, gone.encounter.combatants['o1']!.at]).toEqual([{ x: 3, y: 6 }, { x: 2, y: 5 }]);
    const again = act(next, use(me, 'warping-implosion', { at: { x: 0, y: 6 } }), d20s([19, 19], 3)).encounter;
    expect(again.combatants[me]!.resources!['sorcery-points']).toBe(next.combatants[me]!.resources!['sorcery-points']! - 5);
    expect(code(() => act(pit(me, 17), use(me, 'warping-implosion', { at: { x: 3, y: 0 } }), noDice))).toBe('no-feature');
  });
});

describe('Path of the World Tree', () => {
  const me = 'korg-world-tree';
  const rage = (enc: Encounter): Encounter => act(enc, use(me, 'rage'), noDice).encounter;

  it('Vitality of the Tree: Temporary Hit Points with the Rage, and d6s for an ally as each turn starts', () => {
    const enc = pit(me, 3, ['lira']);
    const raged = rage(enc);
    // Vitality Surge: the Barbarian level.
    expect(raged.combatants[me]!.tempHp).toBe(3);
    // Life-Giving Force: at the start of the next turn, Rage Damage (2) d6s showing 3s for the Fighter within 10 feet.
    const round = roundOf(raged, me, d20s([], 3));
    expect(eventsOf(round.events, 'feature').filter((event) => event.feature === 'vitality-of-the-tree').map((event) => event.targets)).toEqual([['lira']]);
    expect(round.encounter.combatants['lira']!.tempHp).toBe(6);
    expect(ids(round.encounter.combatants['lira']!.effects)).toContain('vitality-of-the-tree');
    // The lent points leave with the Rage.
    // (A turn without an attack, and the Rage is over.)
    const ended = act(without(round.encounter, me, 'vitality-of-the-tree'), { type: 'end_turn', actorId: me }, d20s([], 3));
    expect(ids(ended.encounter.combatants[me]!.effects)).not.toContain('rage');
    expect([ended.encounter.combatants['lira']!.tempHp, ids(ended.encounter.combatants['lira']!.effects)]).toEqual([0, []]);
    // Nobody within 10 feet, or switched off: nothing is lent. Without the Rage neither.
    const apart = structuredClone(raged);
    stand(apart, 'lira', 3, 12);
    expect(used(roundOf(apart, me, d20s([], 3)))).not.toContain('vitality-of-the-tree');
    expect(used(roundOf(without(raged, me, 'vitality-of-the-tree'), me))).not.toContain('vitality-of-the-tree');
    expect(used(roundOf(enc, me))).not.toContain('vitality-of-the-tree');
    expect(act(pit('korg', 3), use('korg', 'rage'), noDice).encounter.combatants['korg']!.tempHp).toBe(0);
  });

  it('Branches of the Tree: an enemy that starts its turn within 30 feet is pulled beside the Barbarian and held', () => {
    const enc = rage(pit(me, 6));
    const far = (o1: Encounter): number => Math.max(Math.abs(o1.combatants['o1']!.at!.x - o1.combatants[me]!.at!.x), Math.abs(o1.combatants['o1']!.at!.y - o1.combatants[me]!.at!.y));
    expect(far(enc)).toBeGreaterThan(1);
    // The ogre fails its Strength save (a 2): it stands next to the Barbarian with a Speed of 0.
    const pulled = act(enc, { type: 'end_turn', actorId: me }, d20s([2], 3));
    expect(used(pulled)).toContain('branches-of-the-tree');
    expect(saveOf(pulled)).toMatchObject({ combatantId: 'o1', ability: 'str', success: false });
    expect(far(pulled.encounter)).toBeLessThanOrEqual(2);
    expect(ids(pulled.encounter.combatants['o1']!.effects)).toContain('halted');
    expect(pulled.encounter.combatants[me]!.reactionUsed).toBe(true);
    // A save made: the Reaction is spent and the ogre stays.
    const stayed = act(enc, { type: 'end_turn', actorId: me }, d20s([19], 3));
    expect([stayed.encounter.combatants['o1']!.at, stayed.encounter.combatants[me]!.reactionUsed]).toEqual([enc.combatants['o1']!.at, true]);
    // Not while calm, not when switched off, not at level 5.
    expect(used(act(pit(me, 6), { type: 'end_turn', actorId: me }, d20s([2], 3)))).not.toContain('branches-of-the-tree');
    const off = without(enc, me, 'branches-of-the-tree');
    expect(used(act(off, { type: 'end_turn', actorId: me }, d20s([2], 3)))).not.toContain('branches-of-the-tree');
    expect(used(act(rage(pit(me, 5)), { type: 'end_turn', actorId: me }, d20s([2], 3)))).not.toContain('branches-of-the-tree');
  });

  it('Battering Roots: 10 feet more reach on its turn, and Push or Topple beside the weapon mastery', () => {
    const enc = pit(me, 10);
    // The ogre stands 10 feet away: out of the reach of a Greataxe at level 9, within it at level 10.
    expect(code(() => act(pit(me, 9), hit(me, 'o1', 'greataxe'), d20s([15], 3)))).not.toBeUndefined();
    const option = turnOptions(enc, me).attacks.find((attack) => attack.weapon === 'greataxe')!;
    expect(option).toMatchObject({ reach: 15, roots: ['push', 'topple'] });
    expect(option.targets.map((target) => target.id)).toContain('o1');
    const pushed = act(enc, hit(me, 'o1', 'greataxe', { roots: 'push' }), d20s([15], 3));
    expect(used(pushed)).toContain('battering-roots');
    expect(eventsOf(pushed.events, 'move').find((event) => event.combatantId === 'o1')).toMatchObject({ how: 'push' });
    // Topple: the ogre fails its Constitution save (a 2) and lies Prone.
    const toppled = act(enc, hit(me, 'o1', 'greataxe', { roots: 'topple' }), d20s([15, 2], 3));
    expect(ids(toppled.encounter.combatants['o1']!.conditions)).toContain('prone');
    // A Light weapon has no roots; a Barbarian of another path neither.
    expect(code(() => act(enc, hit(me, 'o1', 'handaxe', { roots: 'push' }), d20s([15], 3)))).not.toBeUndefined();
    const plain = pit('korg', 10);
    stand(plain, 'o1', 4, 6);
    expect(code(() => act(plain, hit('korg', 'o1', 'greataxe', { roots: 'push' }), d20s([15], 3)))).toBe('no-feature');
    // The longer reach is for its own turn: the ogre walks away from 10 feet without an Opportunity Attack.
    expect(turnOptions(turnOf(endTurn(enc, me), 'o1'), me).attacks).toEqual([]);
  });

  it('Travel along the Tree: 60 feet with the Rage or a Bonus Action, and once a Rage 150 feet with six friends', () => {
    const enc = pit(me, 14, ['lira']);
    expect(code(() => act(enc, use(me, 'travel-along-the-tree', { at: { x: 3, y: 0 } }), noDice))).toBe('no-feature');
    const raged = rage(enc);
    const steps = (at: Encounter) => turnOptions(at, me).features.filter((option) => option.feature === 'travel-along-the-tree');
    expect(steps(raged).map((option) => [option.cost, option.choices, option.targets])).toEqual([['free', undefined, undefined], ['free', ['far'], ['lira']]]);
    // On the turn the Rage began, the step is part of it: the Bonus Action the Rage took is all it costs.
    const stepped = act(raged, use(me, 'travel-along-the-tree', { at: { x: 3, y: 0 } }), noDice).encounter;
    expect(stepped.combatants[me]!.at).toEqual({ x: 3, y: 0 });
    expect(code(() => act(stepped, use(me, 'travel-along-the-tree', { at: { x: 3, y: 6 } }), noDice))).toBe('no-bonus-action');
    // Later it is a Bonus Action; 65 feet is too far for the short step.
    const quiet = structuredClone(raged);
    quiet.combatants[me]!.settings = { ...quiet.combatants[me]!.settings!, reactions: { 'branches-of-the-tree': false, 'vitality-of-the-tree': false } };
    const later = turnOf(endTurn(quiet, me), me);
    expect(steps(later).map((option) => option.cost)).toEqual(['bonus', 'bonus']);
    expect(code(() => act(later, use(me, 'travel-along-the-tree', { at: { x: 16, y: 6 } }), noDice))).not.toBeUndefined();
    // The long step reaches it, takes the Fighter within 10 feet along, and is once for each Rage.
    const far = act(later, use(me, 'travel-along-the-tree', { choice: 'far', targets: ['lira'], at: { x: 16, y: 6 } }), noDice).encounter;
    expect(far.combatants[me]).toMatchObject({ at: { x: 16, y: 6 }, turn: { bonusUsed: true } });
    expect(Math.abs(far.combatants['lira']!.at!.x - 16)).toBeLessThanOrEqual(1);
    // (The Rage is kept going by hand: nobody was attacked on this turn.)
    delete far.combatants[me]!.effects.find((state) => state.id === 'rage')!.until;
    const next = turnOf(endTurn(far, me), me);
    expect(code(() => act(next, use(me, 'travel-along-the-tree', { choice: 'far', at: { x: 3, y: 6 } }), noDice))).toBe('no-uses');
    expect(steps(next).map((option) => option.choices)).toEqual([undefined]);
    expect(code(() => act(later, use(me, 'travel-along-the-tree', { targets: ['lira'], at: { x: 3, y: 0 } }), noDice))).toBe('invalid-target');
    expect(code(() => act(later, use(me, 'travel-along-the-tree', { choice: 'far', targets: ['o1'], at: { x: 3, y: 0 } }), noDice))).toBe('invalid-target');
  });
});

describe('College of Dance', () => {
  const me = 'melis-dance';
  /** The Bard without its armor: Dazzling Footwork asks for that. */
  const dancer = (level: number): Character => ({ ...hero(me, level), equipped: { ...hero(me, level).equipped, armor: undefined, shield: false } });
  const floor = (level: number, others: Parameters<typeof pit>[2] = []): Encounter => {
    const enc = arena([pc(dancer(level)), ...others.map((other) => pc(hero(other, level))), monster('ogre', 'o1', 'near'), monster('ogre', 'o2', 'near')]);
    stand(enc, 'o1', 4, 6);
    return enc;
  };

  it('Dazzling Footwork: Charisma on the Armor Class without armor, Unarmed Strikes with the Bardic Inspiration die and Dexterity', () => {
    const view = characterView(dancer(3), content);
    // 10 + Dexterity 3 + Charisma: no armor, no Shield.
    expect(view.armorClass).toBe(10 + view.sheet.abilityModifiers.dex + view.sheet.abilityModifiers.cha);
    expect(view.armorClassFrom!.parts.map((part) => part.label)).toEqual(['Base', 'Dexterity', 'Charisma']);
    expect(characterView(hero(me, 3), content).armorClassFrom!.parts.map((part) => part.label)).not.toContain('Charisma');
    const strike = view.attacks.find((attack) => attack.weapon === 'unarmed')!;
    expect(strike).toMatchObject({ damageDice: '1d6', ability: 'dex' });
    expect(characterView(dancer(5), content).attacks.find((attack) => attack.weapon === 'unarmed')!.damageDice).toBe('1d8');
    expect(characterView(hero(me, 3), content).attacks.find((attack) => attack.weapon === 'unarmed')!.damageDice).not.toBe('1d6');
    expect(characterView({ ...hero('melis', 3), equipped: { ...hero('melis', 3).equipped, armor: undefined } }, content).armorClass).toBe(10 + view.sheet.abilityModifiers.dex);
  });

  it('Agile Strikes: an Unarmed Strike with every use of Bardic Inspiration', () => {
    const enc = floor(3, ['lira']);
    const uses = enc.combatants[me]!.resources!['bardic-inspiration']!;
    const inspired = act(enc, use(me, 'bardic-inspiration', { targets: ['lira'] }), d20s([15], 3));
    expect(used(inspired)).toContain('agile-strikes');
    expect(eventsOf(inspired.events, 'attack').map((event) => [event.attackerId, event.targetId, event.hit])).toEqual([[me, 'o1', true]]);
    expect(parts(inspired)[0]).toBe(`Unarmed Strike 1d6+${characterView(dancer(3), content).sheet.abilityModifiers.dex} bludgeoning`);
    expect(inspired.encounter.combatants[me]!.resources!['bardic-inspiration']).toBe(uses - 1);
    // Nobody in reach, or armor on: the inspiration goes out without a blow.
    const apart = floor(3, ['lira']);
    stand(apart, 'o1', 8, 6);
    expect(used(act(apart, use(me, 'bardic-inspiration', { targets: ['lira'] }), d20s([15], 3)))).not.toContain('agile-strikes');
    const armored = pit(me, 3, ['lira']);
    stand(armored, 'o1', 4, 6);
    expect(used(act(armored, use(me, 'bardic-inspiration', { targets: ['lira'] }), d20s([15], 3)))).not.toContain('agile-strikes');
  });

  it('Tandem Footwork: a use of Bardic Inspiration, and the die on the Initiative of the Bard and its allies', () => {
    const begun = (level: number) => arena([pc(dancer(level)), pc(hero('lira', level)), monster('ogre', 'o1', 'near')]);
    const enc = begun(6);
    expect(enc.combatants[me]!.resources!['bardic-inspiration']).toBe(characterView(hero(me, 6), content).sheet.resourcesMax['bardic-inspiration']! - 1);
    const plain = begun(5);
    // The same d20s: the die (its highest face, as the arena rolls) lifts both of the party, not the ogre.
    const lift = enc.initiative[me]! - plain.initiative[me]!;
    expect(lift).toBeGreaterThan(0);
    expect(enc.initiative['lira']! - plain.initiative['lira']!).toBe(lift);
    expect(enc.initiative['o1']).toBe(plain.initiative['o1']);
  });

  it('Inspiring Movement: as an enemy ends its turn within 5 feet, the Bard strikes and steps away', () => {
    const enc = floor(6);
    const uses = enc.combatants[me]!.resources!['bardic-inspiration']!;
    const from = enc.combatants[me]!.at!;
    const ended = act(turnOf(endTurn(enc, me), 'o1'), { type: 'end_turn', actorId: 'o1' }, d20s([15], 3));
    expect(used(ended)).toEqual(expect.arrayContaining(['inspiring-movement', 'agile-strikes']));
    expect(ended.encounter.combatants[me]).toMatchObject({ reactionUsed: true, resources: { 'bardic-inspiration': uses - 1 } });
    const to = ended.encounter.combatants[me]!.at!;
    expect(Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))).toBeGreaterThan(0);
    // No Opportunity Attack on the way: the only attack is the Bard's own.
    expect(eventsOf(ended.events, 'attack').map((event) => event.attackerId)).toEqual([me]);
    // Switched off, or with no enemy within 5 feet, the Bard stays.
    const off = without(enc, me, 'inspiring-movement');
    expect(used(act(turnOf(endTurn(off, me), 'o1'), { type: 'end_turn', actorId: 'o1' }, d20s([15], 3)))).toEqual([]);
    const apart = floor(6);
    stand(apart, 'o1', 9, 6);
    expect(used(act(turnOf(endTurn(apart, me), 'o1'), { type: 'end_turn', actorId: 'o1' }, d20s([15], 3)))).toEqual([]);
  });

  it('Leading Evasion: no damage on a Dexterity save made, half on one failed, shared with those within 5 feet', () => {
    const duel = (level: number): Encounter => {
      const enc = arena([pc(dancer(level)), pc(hero('aldric', level)), foe(knowing(hero('tavi', 5), 'fireball'), 'far')]);
      return turnOf(endTurn(enc, me), 'tavi');
    };
    const burn = (enc: Encounter, faces: number[]) => act(enc, cast('tavi', 'fireball', { slotLevel: 3, at: enc.combatants[me]!.at! }), d20s(faces, 3));
    const hurt = (step: ReturnType<typeof burn>, id: string): number => eventsOf(step.events, 'damage').find((event) => event.targetId === id)?.amount ?? 0;
    const enc = duel(14);
    // 8d6 showing 3s: 24. The Bard saves (19) and takes nothing; the Paladin beside it fails (2) and takes half.
    const saved = burn(enc, [19, 2]);
    expect([hurt(saved, me), hurt(saved, 'aldric')]).toEqual([0, 12]);
    // At level 13 it is the usual half and whole.
    const young = burn(duel(13), [19, 2]);
    expect([hurt(young, me), hurt(young, 'aldric')]).toEqual([12, 24]);
    // A friend farther than 5 feet has no share in it.
    const apart = duel(14);
    stand(apart, 'aldric', apart.combatants[me]!.at!.x + 3, apart.combatants[me]!.at!.y);
    expect(hurt(burn(apart, [19, 2]), 'aldric')).toBe(24);
  });
});
