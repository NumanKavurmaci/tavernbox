import { distanceFeet, lightAt, turnOptions, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, passTo, walkTo, who } from './board-helpers.ts';
import { act, cast, code, custom, d20s, eventsOf, foe, hero, hit, knowing, monster, parts, pc, saveOf, swing, turnOf, used } from './helpers.ts';

const effectsOf = (enc: Encounter, id: string): string[] => who(enc, id).effects.map((state) => state.id);
const conditionsOf = (enc: Encounter, id: string): string[] => who(enc, id).conditions.map((state) => state.id);
const spellOf = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).spells.find((option) => option.spell === spell);
const goblin = (id: string, x: number, y: number) => on(monster('goblin-warrior', id, 'far'), x, y);
const bandit = (id: string, x: number, y: number) => on(monster('bandit', id, 'far'), x, y);

describe('wards of the last wave', () => {
  it('Blade Ward: a d4 off every attack roll made against its caster', () => {
    const enc = field([on(pc(hero('tavi-warder', 3)), 3, 5), on(monster('ogre', 'o1', 'far'), 4, 5)]);
    const warded = act(enc, cast('tavi-warder', 'blade-ward')).encounter;
    expect(who(warded, 'tavi-warder').concentration).toBe('blade-ward');
    // The Ogre's 10 + 6 would hit Armor Class 12 either way; the die is on the roll for all to see.
    const struck = act(turnOf(warded, 'o1'), swing(warded, 'o1', 'tavi-warder'), d20s([10, 10, 10], 3));
    expect(eventsOf(struck.events, 'attack')[0]!.roll).toMatchObject({ extra: [{ label: 'Blade Ward', value: -3 }], total: 13 });
    // A roll that the die turns into a miss: 7 + 6 - 3 against Armor Class 12.
    const missed = act(turnOf(warded, 'o1'), swing(warded, 'o1', 'tavi-warder'), d20s([8], 3));
    expect(eventsOf(missed.events, 'attack')[0]).toMatchObject({ hit: false, roll: { total: 11 } });
  });

  it('Arcane Vigor: Hit Point Dice of the caster turned into Hit Points, one more for each slot level above 2', () => {
    const enc = field([on(pc(hero('tavi-warder', 5)), 3, 5), on(monster('ogre', 'o1', 'far'), 10, 5)]);
    // Unhurt, the spell is not offered.
    expect(spellOf(enc, 'tavi-warder', 'arcane-vigor')).toBeUndefined();
    const tavi = who(enc, 'tavi-warder');
    tavi.hp = 5;
    expect(spellOf(enc, 'tavi-warder', 'arcane-vigor')).toMatchObject({ time: 'bonus', slotLevels: [2, 3] });
    // Two d6 that show 4 each, and Intelligence +4.
    const mended = act(enc, cast('tavi-warder', 'arcane-vigor', { slotLevel: 2 }), d20s([], 4));
    expect(who(mended.encounter, 'tavi-warder')).toMatchObject({ hp: 5 + 8 + 4, hitDice: 3 });
    // A level 3 slot rolls three; with one die left, that one.
    expect(who(act(enc, cast('tavi-warder', 'arcane-vigor', { slotLevel: 3 }), d20s([], 4)).encounter, 'tavi-warder').hitDice).toBe(2);
    tavi.hitDice = 1;
    expect(who(act(enc, cast('tavi-warder', 'arcane-vigor', { slotLevel: 3 }), d20s([], 4)).encounter, 'tavi-warder')).toMatchObject({ hitDice: 0, hp: 5 + 4 + 4 });
    tavi.hitDice = 0;
    expect(spellOf(enc, 'tavi-warder', 'arcane-vigor')).toBeUndefined();
    expect(code(() => act(enc, cast('tavi-warder', 'arcane-vigor', { slotLevel: 2 })))).toBe('no-uses');
  });

  it('Elemental Weapon: a bonus on the attack roll and dice of the chosen type on a hit, both larger with a level 5 slot', () => {
    const enc = field([on(pc(hero('yaren-shell', 9)), 3, 5), on(pc(hero('lira', 9)), 3, 6), on(monster('ogre', 'o1', 'far'), 4, 6)]);
    expect(spellOf(enc, 'yaren-shell', 'elemental-weapon')).toMatchObject({ choices: ['acid', 'cold', 'fire', 'lightning', 'thunder'], targets: ['yaren-shell', 'lira'] });
    const blade = who(enc, 'lira').weapons!.find((carried) => carried.def.damageType === 'slashing')!.def.index;
    const plain = eventsOf(act(turnOf(enc, 'lira'), hit('lira', 'o1', blade), d20s([15], 2)).events, 'attack')[0]!.roll.total;
    const cold = act(enc, cast('yaren-shell', 'elemental-weapon', { targets: ['lira'], choice: 'cold', slotLevel: 3 })).encounter;
    expect(who(cold, 'lira').effects).toContainEqual(expect.objectContaining({ id: 'elemental-weapon', value: 1, damageType: 'cold' }));
    const struck = act(turnOf(cold, 'lira'), hit('lira', 'o1', blade), d20s([15], 2));
    expect(eventsOf(struck.events, 'attack')[0]!.roll.total).toBe(plain + 1);
    expect(parts(struck)).toContain('Elemental Weapon 1d4 cold');
    const colder = act(enc, cast('yaren-shell', 'elemental-weapon', { targets: ['lira'], choice: 'cold', slotLevel: 5 })).encounter;
    const harder = act(turnOf(colder, 'lira'), hit('lira', 'o1', blade), d20s([15], 2));
    expect(eventsOf(harder.events, 'attack')[0]!.roll.total).toBe(plain + 2);
    expect(parts(harder)).toContain('Elemental Weapon 2d4 cold');
    // It is the Druid's Concentration that holds it.
    expect(who(colder, 'yaren-shell').concentration).toBe('elemental-weapon');
  });

  it('Fount of Moonlight: light, Resistance to Radiant damage, 2d6 Radiant on melee hits, and a Reaction that blinds', () => {
    const enc = field([on(pc(hero('yaren-shell', 9)), 3, 5), on(monster('ogre', 'o1', 'far'), 4, 5)]);
    enc.light = 'dark';
    const lit = act(enc, cast('yaren-shell', 'fount-of-moonlight')).encounter;
    expect(lightAt(lit, who(lit, 'o1'))).toBe('bright');
    expect(who(lit, 'yaren-shell').effects).toContainEqual(expect.objectContaining({ id: 'fount-of-moonlight', dc: who(enc, 'yaren-shell').sheet!.spellcasting!.saveDc }));
    // The Ogre hits; the Druid answers, and the Ogre fails its Constitution save (the second d20 is the Druid's for its Concentration).
    const struck = act(turnOf(lit, 'o1'), swing(lit, 'o1', 'yaren-shell'), d20s([15, 15, 2], 3));
    expect(used(struck)).toContain('Fount of Moonlight');
    expect(conditionsOf(struck.encounter, 'o1')).toContain('blinded');
    expect(who(struck.encounter, 'yaren-shell').reactionUsed).toBe(true);
    // A melee hit of the Druid's own carries the moonlight.
    const staff = who(lit, 'yaren-shell').weapons![0]!.def.index;
    const blow = act(turnOf(turnOf(lit, 'o1'), 'yaren-shell'), hit('yaren-shell', 'o1', staff), d20s([18], 2));
    expect(parts(blow)).toContain('Fount of Moonlight 2d6 radiant');
  });
});

describe('auras of the last wave', () => {
  it('Aura of Vitality: 2d6 Hit Points for the one within 30 feet that needs them most, at the casting and as each turn of the caster starts', () => {
    const enc = field([on(pc(hero('maren-calm', 5)), 3, 5), on(pc(hero('lira', 5)), 4, 5), on(pc(hero('korg', 5)), 13, 12), on(monster('ogre', 'o1', 'far'), 10, 5)]);
    who(enc, 'lira').hp = 10;
    who(enc, 'korg').hp = 1;
    // Korg is worse off, but more than 30 feet away.
    expect(distanceFeet(enc, who(enc, 'maren-calm'), who(enc, 'korg'))).toBeGreaterThan(30);
    const cast1 = act(enc, cast('maren-calm', 'aura-of-vitality'), d20s([], 3));
    expect(eventsOf(cast1.events, 'heal')).toMatchObject([{ targetId: 'lira', amount: 6, source: 'Aura of Vitality' }]);
    expect(who(cast1.encounter, 'maren-calm').concentration).toBe('aura-of-vitality');
    // Round the table: when the Cleric's turn starts again, Lira has 6 more.
    const round = passTo(passTo(cast1.encounter, 'o1').encounter, 'maren-calm', 2, 3);
    expect(eventsOf(round.events, 'heal')).toMatchObject([{ targetId: 'lira', amount: 6 }]);
    // Nobody hurt within the aura: nothing happens.
    who(enc, 'lira').hp = who(enc, 'lira').hpMax;
    expect(eventsOf(act(enc, cast('maren-calm', 'aura-of-vitality'), d20s([], 3)).events, 'heal')).toEqual([]);
  });

  it('Aura of Purity: Resistance to Poison damage and Advantage on saves against its seven conditions, for the caster and its allies in it', () => {
    const enemy = foe(custom('zehra', 7, { cantrips: ['poison-spray'], prepared: [[1, 'hold-person']] }));
    const enc = field([on(pc(hero('maren-calm', 7)), 3, 5), on(pc(hero('lira', 7)), 4, 5), on(pc(hero('nira', 7)), 12, 11), on(enemy, 7, 7)]);
    expect(distanceFeet(enc, who(enc, 'maren-calm'), who(enc, 'nira'))).toBeGreaterThan(30);
    const pure = turnOf(act(enc, cast('maren-calm', 'aura-of-purity')).encounter, 'zehra');
    expect(who(pure, 'maren-calm').concentration).toBe('aura-of-purity');
    // Hold Person would paralyze: in the aura the save has Advantage, outside it has none.
    expect(saveOf(act(pure, cast('zehra', 'hold-person', { targets: ['lira'] }), d20s([3, 15]))).roll).toMatchObject({ mode: 'advantage', advantage: ['Aura of Purity'] });
    expect(saveOf(act(pure, cast('zehra', 'hold-person', { targets: ['nira'] }), d20s([15]))).roll).toMatchObject({ mode: 'normal', advantage: [] });
    // Poison Spray: half as much in the aura.
    const inside = eventsOf(act(pure, cast('zehra', 'poison-spray', { targets: ['lira'] }), d20s([18], 6)).events, 'damage')[0]!;
    const outside = eventsOf(act(pure, cast('zehra', 'poison-spray', { targets: ['nira'] }), d20s([18], 6)).events, 'damage')[0]!;
    expect(inside).toMatchObject({ adjustments: ['resistance'], amount: Math.floor(outside.amount / 2) });
    expect(outside.adjustments).toEqual([]);
  });

  it('Aura of Life: its Resistance to Necrotic damage is for the allies in the aura too', () => {
    const enemy = foe(custom('zehra', 7, { cantrips: ['chill-touch'] }));
    const enc = field([on(pc(hero('maren-calm', 7)), 3, 5), on(pc(hero('lira', 7)), 4, 5), on(enemy, 5, 5)]);
    const alive = turnOf(act(enc, cast('maren-calm', 'aura-of-life')).encounter, 'zehra');
    expect(eventsOf(act(alive, cast('zehra', 'chill-touch', { targets: ['lira'] }), d20s([18], 6)).events, 'damage')[0]!.adjustments).toEqual(['resistance']);
  });

  it('Circle of Power: Advantage on saves against spells, and no damage where a successful save would halve it', () => {
    const enemy = foe(hero('tavi', 9));
    const enc = field([on(pc(hero('maren-calm', 9)), 3, 5), on(pc(hero('lira', 9)), 4, 5), on(pc(hero('nira', 9)), 12, 11), on(enemy, 8, 8)]);
    const warded = turnOf(act(enc, cast('maren-calm', 'circle-of-power')).encounter, 'tavi');
    // A Fireball on Lira alone: both dice high, the save is made, and nothing burns her.
    const saved = act(warded, cast('tavi', 'fireball', { slotLevel: 3, at: { x: 5, y: 3 } }), d20s(Array.from({ length: 10 }, () => 18), 3));
    const lira = eventsOf(saved.events, 'save').find((event) => event.combatantId === 'lira')!;
    expect(lira).toMatchObject({ success: true, roll: { mode: 'advantage', advantage: ['Circle of Power'] } });
    expect(eventsOf(saved.events, 'damage').filter((event) => event.targetId === 'lira')).toEqual([]);
    // A failed save burns as ever.
    const burnt = act(warded, cast('tavi', 'fireball', { slotLevel: 3, at: { x: 5, y: 3 } }), d20s(Array.from({ length: 10 }, () => 1), 3));
    expect(eventsOf(burnt.events, 'damage').find((event) => event.targetId === 'lira')!.adjustments).toEqual([]);
    // Outside the aura a made save still means half.
    const far = act(warded, cast('tavi', 'fireball', { slotLevel: 3, at: { x: 12, y: 12 } }), d20s([18, 18], 3));
    expect(eventsOf(far.events, 'save')[0]).toMatchObject({ combatantId: 'nira', success: true, roll: { mode: 'normal' } });
    expect(eventsOf(far.events, 'damage')[0]).toMatchObject({ targetId: 'nira', adjustments: ['halved'] });
  });
});

describe('spells of the last wave that bend what a creature does', () => {
  it('Remove Curse: ends what Bestow Curse laid on a creature, and its caster lets go', () => {
    const enemy = foe(knowing(hero('maren', 9), 'bestow-curse'));
    const enc = field([on(pc(hero('aldric-duelist', 9)), 3, 5), on(pc(hero('lira', 9)), 4, 5), on(enemy, 5, 5)]);
    // Nobody is cursed: nobody to cast it on.
    expect(spellOf(enc, 'aldric-duelist', 'remove-curse')!.targets).toEqual([]);
    const cursed = act(turnOf(enc, 'maren'), cast('maren', 'bestow-curse', { targets: ['lira'], choice: 'feeble', slotLevel: 3 }), d20s([2, 2])).encounter;
    expect(effectsOf(cursed, 'lira')).toContain('cursed');
    expect(who(cursed, 'maren').concentration).toBe('bestow-curse');
    const paladin = turnOf(cursed, 'aldric-duelist');
    expect(spellOf(paladin, 'aldric-duelist', 'remove-curse')!.targets).toEqual(['lira']);
    const freed = act(paladin, cast('aldric-duelist', 'remove-curse', { targets: ['lira'] })).encounter;
    expect(effectsOf(freed, 'lira')).not.toContain('cursed');
    expect(who(freed, 'maren').concentration).toBeUndefined();
  });

  describe('Compelled Duel', () => {
    const table = (): Encounter => field([on(pc(hero('aldric-duelist', 5)), 3, 5), on(pc(hero('lira', 5)), 4, 6), bandit('b1', 4, 5), bandit('b2', 3, 4)]);
    const challenged = (): Encounter => act(table(), cast('aldric-duelist', 'compelled-duel', { targets: ['b1'] }), d20s([2])).encounter;
    const blade = (enc: Encounter, id: string): string => who(enc, id).weapons!.find((carried) => !carried.def.ranged)!.def.index;

    it('gives the challenged creature Disadvantage against everyone but its challenger, and keeps it within 30 feet', () => {
      const duel = challenged();
      expect(who(duel, 'aldric-duelist')).toMatchObject({ concentration: 'compelled-duel', turn: { bonusUsed: true } });
      expect(who(duel, 'b1').effects).toContainEqual(expect.objectContaining({ id: 'compelled-duel', sourceId: 'aldric-duelist' }));
      const turn = turnOf(duel, 'b1');
      expect(eventsOf(act(turn, swing(turn, 'b1', 'lira'), d20s([10, 10])).events, 'attack')[0]!.roll.disadvantage).toEqual(['Compelled Duel']);
      expect(eventsOf(act(turn, swing(turn, 'b1', 'aldric-duelist'), d20s([10, 10])).events, 'attack')[0]!.roll.disadvantage).toEqual([]);
      // The Paladin stands at x 3: six squares off is as far as the Bandit goes, though it has the Speed for one more.
      const steps = turnOptions(turn, 'b1').steps!;
      expect(steps.some(([x]) => x === 9)).toBe(true);
      expect(steps.some(([x]) => x > 9)).toBe(false);
      expect(turnOptions(turnOf(table(), 'b1'), 'b1').steps!.some(([x]) => x > 9)).toBe(true);
      // A save made: nothing holds the Bandit.
      expect(effectsOf(act(table(), cast('aldric-duelist', 'compelled-duel', { targets: ['b1'] }), d20s([19])).encounter, 'b1')).toEqual([]);
    });

    it('is over when the challenger attacks someone else, when an ally hurts the challenged, or when a turn ends with the two more than 30 feet apart', () => {
      const duel = challenged();
      // The Paladin's own blade keeps the duel going.
      const kept = act(duel, hit('aldric-duelist', 'b1', blade(duel, 'aldric-duelist')), d20s([15], 1)).encounter;
      expect(effectsOf(kept, 'b1')).toContain('compelled-duel');
      const strayed = act(duel, hit('aldric-duelist', 'b2', blade(duel, 'aldric-duelist')), d20s([15], 1)).encounter;
      expect(effectsOf(strayed, 'b1')).toEqual([]);
      expect(who(strayed, 'aldric-duelist').concentration).toBeUndefined();
      const lira = turnOf(duel, 'lira');
      expect(effectsOf(act(lira, hit('lira', 'b1', blade(lira, 'lira')), d20s([15], 1)).encounter, 'b1')).toEqual([]);
      // Dragged apart before the Paladin's turn ends.
      who(duel, 'b1').at = { x: 12, y: 5 };
      const apart = act(duel, { type: 'end_turn', actorId: 'aldric-duelist' }, d20s([10, 10, 10], 1)).encounter;
      expect(effectsOf(apart, 'b1')).toEqual([]);
    });
  });

  it('Crown of Madness: the charmed Humanoid spends its action on a melee attack on its own side, and the caster keeps the spell with an action each turn', () => {
    const enc = field([on(pc(hero('tavi-warder', 5)), 3, 5), bandit('b1', 8, 5), bandit('b2', 9, 5), on(monster('ogre', 'o1', 'far'), 12, 9)]);
    // The Ogre is a Giant: the crown is for Humanoids.
    expect(spellOf(enc, 'tavi-warder', 'crown-of-madness')!.targets).toEqual(['b1', 'b2']);
    expect(code(() => act(enc, cast('tavi-warder', 'crown-of-madness', { targets: ['o1'] })))).toBe('invalid-target');
    const crowned = act(enc, cast('tavi-warder', 'crown-of-madness', { targets: ['b1'] }), d20s([2])).encounter;
    expect(who(crowned, 'b1').conditions).toContainEqual(expect.objectContaining({ id: 'charmed', source: 'crown-of-madness', sourceId: 'tavi-warder' }));
    expect(effectsOf(crowned, 'tavi-warder')).toContain('crown-of-madness');
    // A save made: no crown, and nothing to keep up.
    expect(effectsOf(act(enc, cast('tavi-warder', 'crown-of-madness', { targets: ['b1'] }), d20s([19])).encounter, 'tavi-warder')).toEqual([]);
    // The Bandit's turn starts with a blow at the other Bandit, and its action is spent.
    const turn = passTo(crowned, 'b1');
    expect(used(turn)).toContain('Crown of Madness');
    expect(eventsOf(turn.events, 'attack').at(-1)).toMatchObject({ attackerId: 'b1', targetId: 'b2' });
    expect(who(turn.encounter, 'b1').turn.actions).toBe(0);
    // Its save at the end of the turn fails (every d20 a 2); round the table, the Wizard is offered the action that keeps the crown.
    const next = passTo(turn.encounter, 'tavi-warder', 2).encounter;
    expect(conditionsOf(next, 'b1')).toContain('charmed');
    expect(spellOf(next, 'tavi-warder', 'crown-of-madness')).toMatchObject({ again: true, time: 'action', slotLevels: [] });
    const kept = act(act(next, cast('tavi-warder', 'crown-of-madness')).encounter, { type: 'end_turn', actorId: 'tavi-warder' }, d20s([2, 2, 2, 2])).encounter;
    expect(who(kept, 'tavi-warder').concentration).toBe('crown-of-madness');
    expect(conditionsOf(kept, 'b1')).toContain('charmed');
    // A turn without it: the spell is over.
    const dropped = act(next, { type: 'end_turn', actorId: 'tavi-warder' }, d20s([2, 2, 2, 2])).encounter;
    expect(who(dropped, 'tavi-warder').concentration).toBeUndefined();
    expect(conditionsOf(dropped, 'b1')).not.toContain('charmed');
  });

  it('Calm Emotions: friends in the sphere are past charm and fear, enemies that fail the save do nothing until their side is hurt', () => {
    const enc = field([on(pc(hero('maren-calm', 5)), 3, 5), on(pc(hero('lira', 5)), 7, 5), bandit('b1', 8, 5), bandit('b2', 9, 5), on(monster('ogre', 'o1', 'far'), 9, 7)]);
    who(enc, 'lira').conditions.push({ id: 'frightened', source: 'test', sourceId: 'o1' });
    const calm = act(enc, cast('maren-calm', 'calm-emotions', { at: { x: 7, y: 5 } }), d20s([2, 2]));
    // The Ogre stands in the sphere, but it is no Humanoid: only the Bandits save.
    expect(eventsOf(calm.events, 'save').map((event) => event.combatantId).toSorted()).toEqual(['b1', 'b2']);
    expect(conditionsOf(calm.encounter, 'lira')).toEqual([]);
    expect(effectsOf(calm.encounter, 'lira')).toEqual(['calm-emotions']);
    expect(conditionsOf(calm.encounter, 'b1')).toEqual(['incapacitated']);
    expect(conditionsOf(calm.encounter, 'b2')).toEqual(['incapacitated']);
    expect(conditionsOf(calm.encounter, 'o1')).toEqual([]);
    // Lira cuts one Bandit: it is itself again, and so is the one that saw it.
    const lira = turnOf(calm.encounter, 'lira');
    const cut = act(lira, hit('lira', 'b1', who(lira, 'lira').weapons!.find((carried) => !carried.def.ranged)!.def.index), d20s([15], 1)).encounter;
    expect(conditionsOf(cut, 'b1')).toEqual([]);
    expect(conditionsOf(cut, 'b2')).toEqual([]);
    // One who saved is not touched.
    expect(conditionsOf(act(enc, cast('maren-calm', 'calm-emotions', { at: { x: 7, y: 5 } }), d20s([19, 19])).encounter, 'b1')).toEqual([]);
  });

  it('Antilife Shell: the living do not come within 10 feet of the caster, the Undead do, and walking the shell over someone ends it', () => {
    const enc = field([on(pc(hero('yaren-shell', 9)), 3, 5), goblin('g1', 4, 5), goblin('g2', 9, 5), on(monster('skeleton', 's1', 'far'), 9, 7)]);
    const shell = act(enc, cast('yaren-shell', 'antilife-shell')).encounter;
    expect(who(shell, 'yaren-shell').concentration).toBe('antilife-shell');
    // Two squares from the Druid, in a straight line: 10 feet.
    const near = ([x, y]: [number, number, number]): boolean => (y === 5 && Math.abs(x - 3) <= 2) || (x === 3 && Math.abs(y - 5) <= 2);
    // The Goblin outside it finds every square within 10 feet shut; the one inside moves as it likes; a Skeleton walks in.
    expect(turnOptions(turnOf(shell, 'g2'), 'g2').steps!.some(near)).toBe(false);
    expect(turnOptions(turnOf(enc, 'g2'), 'g2').steps!.some(near)).toBe(true);
    expect(code(() => act(turnOf(shell, 'g2'), walkTo('g2', 5, 5), d20s([10])))).toBe('unreachable');
    expect(turnOptions(turnOf(shell, 'g1'), 'g1').steps!.some(near)).toBe(true);
    expect(turnOptions(turnOf(shell, 's1'), 's1').steps!.some(near)).toBe(true);
    // The Druid walks up to the Goblin it kept out: the shell is gone.
    const walked = act(shell, walkTo('yaren-shell', 7, 5), d20s([3, 3, 3])).encounter;
    expect(effectsOf(walked, 'yaren-shell')).not.toContain('antilife-shell');
    expect(who(walked, 'yaren-shell').concentration).toBeUndefined();
    // A step that brings nobody new into it keeps it.
    expect(effectsOf(act(shell, walkTo('yaren-shell', 3, 6), d20s([3, 3, 3])).encounter, 'yaren-shell')).toContain('antilife-shell');
  });
});
