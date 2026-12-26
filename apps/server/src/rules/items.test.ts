import { ITEM_USES, applyCombatant, autoTurn, characterView, fixedRng, handIn, longRest, seededRng, startEncounter, turnOptions, type Character, type CombatCommand, type Encounter } from '@dnd/rules-engine';
import { findEquipment, findSrd } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { field as onBoard, ground, on, who } from './board-helpers.ts';
import { ZONES, act, arena, cast, code, content, custom, d20s, engaged, eventsOf, hero, hit, knowing, monster, parts, pc, saveOf, turnOf, use, withMagic, type HeroId } from './helpers.ts';

/** A sample character with these items in the pack. */
const carrying = (id: HeroId, level: number, items: Record<string, number>): Character => {
  const character = structuredClone(hero(id, level));
  for (const [index, count] of Object.entries(items)) character.inventory.push({ index, count });
  return character;
};
const item = (actorId: string, index: string, targetId?: string): CombatCommand => ({ type: 'item', actorId, item: index, ...(targetId ? { targetId } : {}) });
const itemsOf = (enc: Encounter, id: string) => turnOptions(enc, id).items;
const offered = (enc: Encounter, id: string, index: string) => itemsOf(enc, id).find((option) => option.item === index);
const effectsOf = (enc: Encounter, id: string): string[] => enc.combatants[id]!.effects.map((state) => state.id);
/** A fight the first character opens: the heroes and one creature in the near zone, another in the far one. */
const field = (heroes: Character[], near = 'ogre', far = 'ogre'): Encounter =>
  arena([...heroes.map((one) => pc(one)), monster(near, 'o1', 'near'), monster(far, 'o2', 'far')]);

describe('items: the list', () => {
  it('names only things the rule data knows, grades of the Potion of Healing, or what a spell makes', () => {
    for (const [index, use] of Object.entries(ITEM_USES)) {
      const known = findEquipment(index)?.name ?? (findSrd('magic-items', index) as { name?: string } | undefined)?.name;
      if (index.startsWith('potion-of-healing-') || 'fades' in use) continue;
      expect(known, index).toBe(use.name);
    }
  });

  it('shows a magic potion by its name on the character sheet', () => {
    const view = characterView(carrying('lira', 1, { 'potion-of-speed': 1, antitoxin: 1, acid: 1 }), content);
    const shown = (index: string) => view.inventory.find((entry) => entry.index === index);
    expect(shown('potion-of-speed')).toMatchObject({ name: 'Potion of Speed', use: 'drink' });
    // What can be used outside a fight says so; a flask to throw does not.
    expect(shown('antitoxin')?.use).toBe('self');
    expect(shown('acid')?.use).toBeUndefined();
    expect(shown('greatsword')?.use).toBeUndefined();
  });
});

describe('items in a fight: potions', () => {
  it('Potion of Healing: a Bonus Action, 2d4 + 2, and one potion less', () => {
    const enc = field([carrying('lira', 3, { 'potion-of-healing': 2 }), hero('maren', 3)]);
    enc.combatants.lira!.hp = 5;
    expect(offered(enc, 'lira', 'potion-of-healing')).toEqual({ item: 'potion-of-healing', name: 'Potion of Healing', count: 2, cost: 'bonus', targets: ['lira'], maxTargets: 1, range: 5, rolls: { healing: '2d4+2' } });
    const drunk = act(enc, item('lira', 'potion-of-healing'), [3, 4]);
    expect(eventsOf(drunk.events, 'item')[0]).toEqual({ type: 'item', combatantId: 'lira', item: 'potion-of-healing', name: 'Potion of Healing', targets: [] });
    expect(eventsOf(drunk.events, 'heal')[0]).toMatchObject({ targetId: 'lira', amount: 9 });
    const lira = drunk.encounter.combatants.lira!;
    expect(lira.items).toMatchObject({ 'potion-of-healing': 1 });
    expect(lira.turn.bonusUsed).toBe(true);
    expect(lira.turn.actions).toBe(1);
    // The Bonus Action is spent: nothing that costs one is offered again this turn.
    expect(itemsOf(drunk.encounter, 'lira')).toEqual([]);
    expect(code(() => act(drunk.encounter, item('lira', 'potion-of-healing')))).toBe('no-bonus-action');
  });

  it('is poured into a fallen friend within 5 feet, who gets up', () => {
    const enc = field([carrying('maren', 3, { 'potion-of-healing': 1 }), hero('lira', 3)]);
    const lira = enc.combatants.lira!;
    Object.assign(lira, { hp: 0, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' }], deathSaves: { successes: 0, failures: 2 } });
    expect(offered(enc, 'maren', 'potion-of-healing')?.targets).toEqual(['lira']);
    const given = act(enc, item('maren', 'potion-of-healing', 'lira'), [1, 1]);
    expect(eventsOf(given.events, 'item')[0]!.targets).toEqual(['lira']);
    expect(given.encounter.combatants.lira).toMatchObject({ hp: 4, deathSaves: { successes: 0, failures: 0 } });
    expect(given.encounter.combatants.lira!.conditions.map((state) => state.id)).toEqual(['prone']);
    // The last potion is gone, and an enemy cannot be made to drink one.
    expect(code(() => act(given.encounter, item('maren', 'potion-of-healing', 'lira')))).toBe('no-item');
    expect(code(() => act(enc, item('maren', 'potion-of-healing', 'o1')))).toBe('invalid-target');
    // A friend in the far zone is out of reach.
    const apart = arena([pc(carrying('maren', 3, { 'potion-of-healing': 1 })), pc(hero('lira', 3), 'far'), monster('ogre', 'o1', 'far')]);
    apart.combatants.lira!.hp = 1;
    expect(offered(apart, 'maren', 'potion-of-healing')).toBeUndefined();
    expect(code(() => act(apart, item('maren', 'potion-of-healing', 'lira')))).toBe('invalid-target');
  });

  it('heals more by grade, and all it can under Beacon of Hope', () => {
    const enc = field([carrying('lira', 12, { 'potion-of-healing-greater': 1, 'potion-of-healing-superior': 1, 'potion-of-healing-supreme': 1 })]);
    enc.combatants.lira!.hp = 1;
    const amount = (index: string, faces: number[], from = enc): number => eventsOf(act(from, item('lira', index), faces).events, 'heal')[0]!.amount;
    expect(amount('potion-of-healing-greater', [1, 2, 3, 4])).toBe(14);
    expect(amount('potion-of-healing-superior', [1, 1, 1, 1, 1, 1, 1, 1])).toBe(16);
    expect(amount('potion-of-healing-supreme', Array(10).fill(2))).toBe(40);
    const hopeful = structuredClone(enc);
    hopeful.combatants.lira!.effects.push({ id: 'beacon-of-hope' });
    expect(amount('potion-of-healing-greater', [], hopeful)).toBe(20);
  });

  it('is not offered to those it would do nothing for', () => {
    const enc = field([carrying('lira', 3, { 'potion-of-healing': 1, 'elixir-of-health': 1, 'potion-of-vitality': 1, 'potion-of-heroism': 1 })]);
    expect(itemsOf(enc, 'lira').map((option) => option.item)).toEqual(['potion-of-heroism']);
    expect(code(() => act(enc, item('lira', 'potion-of-healing')))).toBe('invalid-target');
    const sick = structuredClone(enc);
    sick.combatants.lira!.conditions.push({ id: 'poisoned', source: 'venom' }, { id: 'blinded', source: 'dust' });
    expect(itemsOf(sick, 'lira').map((option) => option.item).sort()).toEqual(['elixir-of-health', 'potion-of-heroism', 'potion-of-vitality']);
    expect(act(sick, item('lira', 'potion-of-vitality')).encounter.combatants.lira!.conditions.map((state) => state.id)).toEqual(['blinded']);
    expect(act(sick, item('lira', 'elixir-of-health')).encounter.combatants.lira!.conditions).toEqual([]);
  });

  it('Heroism, Invulnerability, Resistance, Invisibility and Flying do what the book says', () => {
    const enc = field([carrying('lira', 5, { 'potion-of-heroism': 1, 'potion-of-invulnerability': 1, 'potion-of-resistance': 1, 'potion-of-invisibility': 1, 'potion-of-flying': 1 })]);
    const heroic = act(enc, item('lira', 'potion-of-heroism')).encounter;
    expect(heroic.combatants.lira!.tempHp).toBe(10);
    expect(effectsOf(heroic, 'lira')).toContain('bless');
    // The ogre's club: 2d8 + 4 with every die a 4 is 12, halved by the potion.
    const tough = act(enc, item('lira', 'potion-of-invulnerability')).encounter;
    const struck = act(engaged(turnOf(tough, 'o1'), 'o1', 'lira'), hit('o1', 'lira', 'Greatclub'), d20s([19], 4));
    expect(eventsOf(struck.events, 'damage')[0]).toMatchObject({ rolled: 12, amount: 6 });
    // The d10 of the potion's table: a 3 is Fire.
    const warded = act(enc, item('lira', 'potion-of-resistance'), [3]);
    expect(eventsOf(warded.events, 'item')[0]!.detail).toBe('fire');
    expect(warded.encounter.combatants.lira!.effects).toContainEqual({ id: 'energy-protection', sourceId: 'lira', damageType: 'fire' });
    const unseen = act(enc, item('lira', 'potion-of-invisibility')).encounter;
    expect(unseen.combatants.lira!.conditions).toContainEqual({ id: 'invisible', source: 'invisibility', sourceId: 'lira' });
    // It ends when the drinker attacks, which it does with Advantage this once.
    const shown = act(engaged(unseen, 'lira', 'o1'), hit('lira', 'o1', 'greatsword'), d20s([2, 2]));
    expect(shown.encounter.combatants.lira!.conditions).toEqual([]);
    expect(effectsOf(act(enc, item('lira', 'potion-of-flying')).encounter, 'lira')).toContain('fly');
  });

  it('Potion of Speed: Haste at once, and no lethargy when it wears off', () => {
    const enc = field([carrying('lira', 5, { 'potion-of-speed': 1 })]);
    const fast = act(enc, item('lira', 'potion-of-speed')).encounter;
    expect(fast.combatants.lira!.turn.hasteAction).toBe(true);
    expect(turnOptions(fast, 'lira').hasteAction).toBe(true);
    const over = structuredClone(fast);
    over.combatants.lira!.effects = over.combatants.lira!.effects.map((state) => ({ ...state, until: { at: 'start' as const, of: 'lira', turns: 1 } }));
    const after = turnOf(act(over, { type: 'end_turn', actorId: 'lira' }, d20s([], 1)).encounter, 'lira');
    expect(effectsOf(after, 'lira')).not.toContain('haste');
    expect(after.combatants.lira!.conditions).toEqual([]);
  });

  it('Potion of Poison: 4d6 Poison damage and a Constitution save against being Poisoned', () => {
    const enc = field([carrying('lira', 5, { 'potion-of-poison': 1 })]);
    const drunk = act(enc, item('lira', 'potion-of-poison'), [1, 2, 3, 4, 2]);
    expect(eventsOf(drunk.events, 'damage')[0]).toMatchObject({ rolled: 10, targetId: 'lira' });
    expect(saveOf(drunk)).toMatchObject({ ability: 'con', dc: 13, success: false });
    expect(drunk.encounter.combatants.lira!.conditions.map((state) => state.id)).toEqual(['poisoned']);
    // Antitoxin first: the save is rolled with Advantage.
    const careful = act(field([carrying('lira', 5, { 'potion-of-poison': 1, antitoxin: 1 })]), item('lira', 'antitoxin')).encounter;
    expect(offered(enc, 'lira', 'antitoxin')).toBeUndefined();
    // What is used on its user alone is not poured into somebody else by naming them.
    expect(() => act(field([carrying('lira', 5, { antitoxin: 1 }), hero('maren')]), item('lira', 'antitoxin', 'maren'))).toThrow(/Antitoxin cannot be used on Maren/);
    const ready = turnOf(act(careful, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira');
    expect(saveOf(act(ready, item('lira', 'potion-of-poison'), [1, 1, 1, 1, 2, 19])).roll).toMatchObject({ mode: 'advantage', advantage: ['Antitoxin'] });
  });
});

describe('items in a fight: thrown at an enemy', () => {
  it('Acid takes the place of one attack: a Dexterity save or 2d6 Acid damage', () => {
    const enc = field([carrying('lira', 5, { acid: 2 })]);
    // Lira: Dexterity 13 (+1) and Proficiency Bonus 3. The ogre in the far zone is more than 20 feet away.
    expect(offered(enc, 'lira', 'acid')).toMatchObject({ cost: 'attack', targets: ['o1'], count: 2 });
    const thrown = act(enc, item('lira', 'acid', 'o1'), d20s([5], 3));
    expect(saveOf(thrown)).toMatchObject({ combatantId: 'o1', ability: 'dex', dc: 12, success: false, source: 'Acid' });
    expect(parts(thrown)).toEqual(['Acid 2d6 acid']);
    expect(eventsOf(thrown.events, 'damage')[0]!.amount).toBe(6);
    // Extra Attack: the Attack action is taken and one attack of it is left.
    expect(thrown.encounter.combatants.lira!.turn).toMatchObject({ actions: 0, attacksLeft: 1 });
    expect(offered(thrown.encounter, 'lira', 'acid')).toMatchObject({ count: 1 });
    const again = act(thrown.encounter, item('lira', 'acid', 'o1'), d20s([18], 3));
    expect(eventsOf(again.events, 'damage')).toEqual([]);
    expect(again.encounter.combatants.lira!.turn.attacksLeft).toBe(0);
    expect(again.encounter.combatants.lira!.items).toMatchObject({ acid: 0 });
    expect(itemsOf(again.encounter, 'lira')).toEqual([]);
    expect(code(() => act(enc, item('lira', 'acid', 'o2')))).toBe('invalid-target');
    expect(code(() => act(enc, item('lira', 'acid')))).toBe('invalid-target');
  });

  it("Alchemist's Fire burns until the creature spends an action on it", () => {
    const enc = field([carrying('lira', 5, { 'alchemists-fire': 1 })]);
    const lit = act(enc, item('lira', 'alchemists-fire', 'o1'), d20s([5], 3));
    expect(parts(lit)).toEqual(["Alchemist's Fire 1d4 fire"]);
    expect(effectsOf(lit.encounter, 'o1')).toContain('burning');
    const next = act(lit.encounter, { type: 'end_turn', actorId: 'lira' }, d20s([], 2));
    expect(eventsOf(next.events, 'damage')[0]).toMatchObject({ targetId: 'o1', source: 'Burning', amount: 2 });
    // The ogre can roll on the ground: the fire is out and it lies Prone.
    expect(turnOptions(next.encounter, 'o1').escapes).toEqual(['burning']);
    const out = act(next.encounter, { type: 'escape', actorId: 'o1', from: 'burning' });
    expect(effectsOf(out.encounter, 'o1')).not.toContain('burning');
    expect(out.encounter.combatants.o1!.conditions.map((state) => state.id)).toEqual(['prone']);
    expect(out.encounter.combatants.o1!.turn.actions).toBe(0);
  });

  it('Holy Water is for Fiends and Undead only', () => {
    const enc = field([carrying('lira', 5, { 'holy-water': 1 })], 'ogre', 'ogre');
    expect(offered(enc, 'lira', 'holy-water')).toBeUndefined();
    expect(code(() => act(enc, item('lira', 'holy-water', 'o1')))).toBe('invalid-target');
    const crypt = field([carrying('lira', 5, { 'holy-water': 1 })], 'skeleton');
    const doused = act(crypt, item('lira', 'holy-water', 'o1'), d20s([2], 5));
    expect(parts(doused)).toEqual(['Holy Water 2d8 radiant']);
    expect(eventsOf(doused.events, 'damage')[0]!.amount).toBe(10);
  });

  it('Oil: the first Fire damage in the next minute burns for 5 more', () => {
    const enc = field([carrying('lira', 5, { oil: 1, 'alchemists-fire': 1 })]);
    const oiled = act(enc, item('lira', 'oil', 'o1'), d20s([2]));
    expect(effectsOf(oiled.encounter, 'o1')).toContain('oiled');
    const lit = act(oiled.encounter, item('lira', 'alchemists-fire', 'o1'), d20s([2], 3));
    expect(parts(lit)).toEqual(["Alchemist's Fire 1d4 fire", 'Oil 5 fire']);
    expect(eventsOf(lit.events, 'damage')[0]!.amount).toBe(8);
    expect(effectsOf(lit.encounter, 'o1')).not.toContain('oiled');
  });

  it('Net: Restrained until an action and a DC 10 Strength (Athletics) check get the creature out', () => {
    const enc = field([carrying('lira', 5, { net: 2 })]);
    const caught = act(enc, item('lira', 'net', 'o1'), d20s([2]));
    expect(caught.encounter.combatants.o1!.conditions).toContainEqual({ id: 'restrained', source: 'net', sourceId: 'lira', escapeDc: 10 });
    // A second net over the same creature would be wasted.
    expect(offered(caught.encounter, 'lira', 'net')).toBeUndefined();
    const ogres = turnOf(caught.encounter, 'o1');
    expect(turnOptions(ogres, 'o1').escapes).toEqual(['net']);
    // The ogre plays its own turn: it spends the action on the net. Strength +4: a 5 is not enough, a 6 is.
    const held = autoTurn(ogres, d20s([5]));
    expect(eventsOf(held.events, 'check')[0]).toMatchObject({ check: 'athletics', dc: 10, success: false, reason: 'Get out of a net' });
    expect(held.encounter.combatants.o1!.conditions.map((state) => state.id)).toEqual(['restrained']);
    const free = act(ogres, { type: 'escape', actorId: 'o1' }, d20s([6]));
    expect(free.encounter.combatants.o1!.conditions).toEqual([]);
    // A Huge creature shrugs a net off, so it is not a target.
    const giant = field([carrying('lira', 5, { net: 1 })], 'fire-giant');
    expect(offered(giant, 'lira', 'net')).toBeUndefined();
  });
});

describe('items in a fight: the rest of the pack', () => {
  it('Basic Poison coats a weapon: 1d4 Poison damage on the next hit that cuts or pierces', () => {
    const enc = engaged(field([carrying('lira', 5, { 'poison-basic': 1 })]), 'lira', 'o1');
    expect(offered(enc, 'lira', 'poison-basic')).toEqual({ item: 'poison-basic', name: 'Poison, Basic', count: 1, cost: 'bonus' });
    const coated = act(enc, item('lira', 'poison-basic')).encounter;
    expect(effectsOf(coated, 'lira')).toContain('coated');
    const cut = act(coated, hit('lira', 'o1', 'greatsword'), d20s([15], 2));
    expect(parts(cut)).toContain('Poison 1d4 poison');
    expect(effectsOf(cut.encounter, 'lira')).not.toContain('coated');
    expect(parts(act(cut.encounter, hit('lira', 'o1', 'greatsword'), d20s([15], 2)))).not.toContain('Poison 1d4 poison');
  });

  it("Healer's Kit: an action makes a dying friend stable, and the kit stays", () => {
    const enc = field([carrying('maren', 3, { 'healers-kit': 1 }), hero('lira', 3)]);
    expect(offered(enc, 'maren', 'healers-kit')).toBeUndefined();
    Object.assign(enc.combatants.lira!, { hp: 0, conditions: [{ id: 'unconscious', source: 'dying' }, { id: 'prone', source: 'dying' }], deathSaves: { successes: 1, failures: 2 } });
    expect(offered(enc, 'maren', 'healers-kit')).toMatchObject({ cost: 'action', targets: ['lira'] });
    const step = act(enc, item('maren', 'healers-kit', 'lira'));
    expect(eventsOf(step.events, 'stabilized')).toEqual([{ type: 'stabilized', combatantId: 'lira' }]);
    const tended = step.encounter;
    expect(tended.combatants.lira).toMatchObject({ hp: 0, stable: true, deathSaves: { successes: 0, failures: 0 } });
    expect(tended.combatants.maren!.turn.actions).toBe(0);
    expect(tended.combatants.maren!.items).toEqual({ 'healers-kit': 1 });
    // Lira's turn comes and goes without a Death Saving Throw.
    const around = act(tended, { type: 'end_turn', actorId: 'maren' }, d20s([]));
    expect(eventsOf(around.events, 'death_save')).toEqual([]);
  });

  it('cannot be used in a Beast form, and an unknown thing is not an item', () => {
    const enc = field([carrying('yaren', 5, { 'potion-of-heroism': 1 })]);
    const beast = act(enc, { type: 'feature', actorId: 'yaren', feature: 'wild-shape', choice: 'wolf' }).encounter;
    expect(itemsOf(beast, 'yaren')).toEqual([]);
    const later = turnOf(act(beast, { type: 'end_turn', actorId: 'yaren' }).encounter, 'yaren');
    expect(code(() => act(later, item('yaren', 'potion-of-heroism')))).toBe('wild-shape');
    expect(code(() => act(enc, item('yaren', 'rope')))).toBe('unknown-item');
  });

  it('what was used is gone from the pack after the fight; the rest stays', () => {
    const lira = carrying('lira', 3, { 'potion-of-healing': 2, acid: 1, rope: 1 });
    const enc = field([lira]);
    enc.combatants.lira!.hp = 5;
    const used = act(act(enc, item('lira', 'potion-of-healing'), [1, 1]).encounter, item('lira', 'acid', 'o1'), d20s([20])).encounter;
    const after = applyCombatant(lira, used.combatants.lira!);
    const count = (index: string): number | undefined => after.inventory.find((entry) => entry.index === index)?.count;
    expect(count('potion-of-healing')).toBe(1);
    expect(count('acid')).toBeUndefined();
    expect(count('rope')).toBe(1);
    expect(after.inventory.length).toBe(lira.inventory.length - 1);
  });
});

describe('what the screen is told about a turn', () => {
  it('movementMax is what the turn gave: what is left and what was spent', () => {
    const enc = field([hero('lira', 5)]);
    expect(turnOptions(enc, 'lira')).toMatchObject({ movement: 30, movementMax: 30 });
    const stepped = act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter;
    expect(turnOptions(stepped, 'lira')).toMatchObject({ movement: 25, movementMax: 30 });
    const dashed = act(stepped, { type: 'action', actorId: 'lira', action: 'dash' }).encounter;
    expect(turnOptions(dashed, 'lira')).toMatchObject({ movement: 55, movementMax: 60 });
  });

  it('every attack says what it costs', () => {
    const enc = engaged(field([hero('lira', 5)]), 'lira', 'o1');
    const costs = (from: Encounter, id: string): string[] => [...new Set(turnOptions(from, id).attacks.map((attack) => attack.cost))];
    expect(costs(enc, 'lira')).toEqual(['action']);
    const once = act(enc, hit('lira', 'o1', 'greatsword'), d20s([2])).encounter;
    expect(costs(once, 'lira')).toEqual(['attack']);
    // A Monk: the Attack action, and an Unarmed Strike as a Bonus Action.
    const monk = engaged(field([hero('suna', 5)]), 'suna', 'o1');
    const strikes = turnOptions(monk, 'suna').attacks.filter((attack) => attack.weapon === 'unarmed');
    expect(strikes.map((attack) => [attack.bonus ?? false, attack.cost])).toEqual([[false, 'action'], [true, 'bonus']]);
    // Two Light weapons: the extra attack is the Bonus Action, or part of the Attack action with Nick.
    const rogue = engaged(field([hero('doran', 5)]), 'doran', 'o1');
    const first = turnOptions(rogue, 'doran').attacks.find((attack) => !attack.extra && attack.targets.some((target) => target.how === 'melee'))!;
    const swung = act(rogue, hit('doran', 'o1', first.weapon), d20s([2])).encounter;
    const extra = turnOptions(swung, 'doran').attacks.filter((attack) => attack.extra);
    expect(extra.length).toBeGreaterThan(0);
    for (const attack of extra) expect(['bonus', 'attack']).toContain(attack.cost);
  });
});

describe('Ammunition', () => {
  const arrows = (character: Character): number => character.inventory.find((entry) => entry.index === 'arrows')?.count ?? 0;
  const without = (character: Character, index: string): Character => ({ ...character, inventory: character.inventory.filter((entry) => entry.index !== index) });
  const ogre = () => on(monster('ogre', 'o', 'far'), 10, 4);
  const bow = (enc: Encounter) => turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'shortbow')!;
  /** Lira shoots the Ogre on her turn, and the turn comes round to her again. */
  const volley = (enc: Encounter, d20: number): Encounter => turnOf(act(act(enc, hit('lira', 'o', 'shortbow'), d20s([d20])).encounter, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira');

  it('spends one on every shot, hit or miss, and half of what was shot is found after the fight', () => {
    const lira = hero('lira');
    expect(arrows(lira)).toBe(20);
    let enc = onBoard([on(pc(lira), 3, 4), ogre()]);
    expect(who(enc, 'lira').ammo).toEqual({ arrows: 20 });
    expect(bow(enc)).toMatchObject({ ammo: 20, range: { normal: 80, long: 320 } });
    for (const d20 of [15, 2, 15]) enc = volley(enc, d20);
    expect(who(enc, 'lira')).toMatchObject({ ammo: { arrows: 17 }, shot: { arrows: 3 } });
    expect(bow(enc).ammo).toBe(17);
    // Three were shot: one is found again. A fourth shot would bring back two.
    expect(arrows(applyCombatant(lira, who(enc, 'lira')))).toBe(18);
    expect(arrows(applyCombatant(lira, who(volley(enc, 15), 'lira')))).toBe(18);
    // What was thrown, swung or left in the quiver changes nothing.
    expect(arrows(applyCombatant(lira, who(onBoard([on(pc(lira), 3, 4), ogre()]), 'lira')))).toBe(20);
  });

  it('keeps the arrows and the coins a character is handed in the middle of a fight', () => {
    const lira = hero('lira');
    const enc = volley(onBoard([on(pc(lira), 3, 4), ogre()]), 15);
    // The record has what was given already: twenty more arrows, five more coins.
    const richer: Character = { ...lira, gp: lira.gp + 5, inventory: lira.inventory.map((entry) => (entry.index === 'arrows' ? { ...entry, count: entry.count + 20 } : entry)) };
    const fighting = structuredClone(who(enc, 'lira'));
    handIn(fighting, [{ index: 'arrows', count: 20 }, { index: 'potion-of-healing', count: 1 }], 5);
    expect(fighting).toMatchObject({ ammo: { arrows: 39 }, items: { 'potion-of-healing': 1 }, gp: lira.gp + 5 });
    expect(applyCombatant(richer, fighting)).toMatchObject({ gp: lira.gp + 5 });
    expect(arrows(applyCombatant(richer, fighting))).toBe(39);
    // A table that does not count arrows has none to add to.
    const free = structuredClone(who(startEncounter({ zones: ZONES, combatants: [on(pc(lira), 3, 4), ogre()], board: ground(), freeAmmunition: true }, fixedRng([20, 1, 1, 1])).encounter, 'lira'));
    handIn(free, [{ index: 'arrows', count: 20 }]);
    expect(free.ammo).toBeUndefined();
    expect(arrows(applyCombatant(richer, free))).toBe(40);
  });

  it('leaves a bow with nothing to shoot shown, with no targets and a refusal', () => {
    const enc = onBoard([on(pc(without(hero('lira'), 'arrows')), 3, 4), ogre()]);
    expect(who(enc, 'lira').ammo).toEqual({});
    expect(bow(enc)).toMatchObject({ ammo: 0, targets: [] });
    expect(bow(enc)).not.toHaveProperty('range');
    expect(code(() => act(enc, hit('lira', 'o', 'shortbow'), d20s([15])))).toBe('no-ammunition');
    // The last arrow goes, and the bow is done; a Javelin still flies.
    let last = onBoard([on(pc({ ...without(hero('lira'), 'arrows'), inventory: [...without(hero('lira'), 'arrows').inventory, { index: 'arrows', count: 1 }] }), 3, 4), ogre()]);
    last = volley(last, 15);
    expect(bow(last)).toMatchObject({ ammo: 0, targets: [] });
    expect(applyCombatant(hero('lira'), who(last, 'lira')).inventory.some((entry) => entry.index === 'arrows')).toBe(false);
    expect(turnOptions(last, 'lira').attacks.find((attack) => attack.weapon === 'javelin')!.targets.map((target) => target.id)).toEqual(['o']);
    // Played by the game, she throws or closes in instead of drawing an empty bow.
    const played = autoTurn(last, seededRng(3));
    expect(eventsOf(played.events, 'attack').map((event) => event.attack)).not.toContain('Shortbow');
  });

  it('is not counted for a monster, or at a table that plays without it', () => {
    expect(monster('goblin-warrior', 'g', 'far').ammo).toBeUndefined();
    const lira = hero('lira');
    let free = startEncounter({ zones: ZONES, combatants: [on(pc(lira), 3, 4), ogre()], board: ground(), freeAmmunition: true }, fixedRng([20, 1, 1, 1])).encounter;
    expect(who(free, 'lira').ammo).toBeUndefined();
    expect(bow(free)).not.toHaveProperty('ammo');
    free = volley(free, 15);
    expect(who(free, 'lira').shot).toBeUndefined();
    expect(arrows(applyCombatant(lira, who(free, 'lira')))).toBe(20);
    // Even with no arrow in the pack.
    const none = startEncounter({ zones: ZONES, combatants: [on(pc(without(lira, 'arrows')), 3, 4), ogre()], board: ground(), freeAmmunition: true }, fixedRng([20, 1, 1, 1])).encounter;
    expect(bow(none).targets.map((target) => target.id)).toEqual(['o']);
  });

  it('is what a magic bow shoots as well', () => {
    const armed = withMagic(hero('lira'), [{ index: 'weapon-1', base: 'shortbow', count: 1 }]);
    const enc = onBoard([on(pc(armed), 3, 4), ogre()]);
    const magic = turnOptions(enc, 'lira').attacks.find((attack) => attack.made === 'shortbow')!;
    expect(magic.ammo).toBe(20);
    const shot = act(enc, hit('lira', 'o', magic.weapon), d20s([15]));
    expect(who(shot.encounter, 'lira').ammo).toEqual({ arrows: 19 });
  });
});

describe('Loading', () => {
  const ogre = () => on(monster('ogre', 'o', 'far'), 10, 4);
  const shot = (weapon: string): CombatCommand => hit('lira', 'o', weapon);
  const option = (enc: Encounter, weapon: string) => turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === weapon)!;
  /** Lira at level 5 has two attacks in her Attack action, and a Heavy Crossbow beside her Shortbow. */
  const lira = (feats?: Parameters<typeof custom>[2]['feats']) => on(pc(custom('lira', 5, { gear: ['heavy-crossbow'], ...(feats ? { feats } : {}) })), 3, 4);

  it('lets one shot off in an Attack action, and leaves the other attack for another weapon', () => {
    const enc = onBoard([lira(), ogre()]);
    expect(who(enc, 'lira').ammo).toEqual({ arrows: 20, bolts: 20 });
    const first = act(enc, shot('heavy-crossbow'), d20s([15])).encounter;
    expect(who(first, 'lira').turn).toMatchObject({ attacksLeft: 1, loaded: ['heavy-crossbow'] });
    expect(option(first, 'heavy-crossbow')).toMatchObject({ reloading: true, targets: [], ammo: 19 });
    expect(code(() => act(first, shot('heavy-crossbow'), d20s([15])))).toBe('loading');
    // The Shortbow has no such property: both of its shots go in one action, and the second attack here is hers too.
    expect(option(first, 'shortbow').targets.map((target) => target.id)).toEqual(['o']);
    const second = act(first, shot('shortbow'), d20s([15])).encounter;
    expect(who(second, 'lira').ammo).toEqual({ arrows: 19, bolts: 19 });
    expect(who(act(act(enc, shot('shortbow'), d20s([15])).encounter, shot('shortbow'), d20s([15])).encounter, 'lira').ammo).toEqual({ arrows: 18, bolts: 20 });
    // On her next turn the crossbow is loaded again.
    const next = turnOf(act(second, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira');
    expect(option(next, 'heavy-crossbow')).not.toHaveProperty('reloading');
    expect(who(act(next, shot('heavy-crossbow'), d20s([15])).encounter, 'lira').ammo).toEqual({ arrows: 19, bolts: 18 });
  });

  it('shoots again in a second action: Action Surge gives up the attack left for it', () => {
    const first = act(onBoard([lira(), ogre()]), shot('heavy-crossbow'), d20s([15])).encounter;
    const surged = act(first, use('lira', 'action-surge')).encounter;
    expect(option(surged, 'heavy-crossbow')).not.toHaveProperty('reloading');
    const again = act(surged, shot('heavy-crossbow'), d20s([15])).encounter;
    expect(who(again, 'lira').turn).toMatchObject({ actions: 0, attacksLeft: 1, loaded: ['heavy-crossbow'] });
    expect(who(again, 'lira').ammo!.bolts).toBe(18);
    expect(code(() => act(again, shot('heavy-crossbow'), d20s([15])))).toBe('loading');
  });

  it('is ignored on a crossbow by Crossbow Expert', () => {
    const enc = onBoard([lira([{ id: 'crossbow-expert', ability: 'dex' }]), ogre()]);
    const first = act(enc, shot('heavy-crossbow'), d20s([15])).encounter;
    expect(who(first, 'lira').turn.loaded).toBeUndefined();
    expect(option(first, 'heavy-crossbow')).not.toHaveProperty('reloading');
    expect(who(act(first, shot('heavy-crossbow'), d20s([15])).encounter, 'lira').ammo!.bolts).toBe(18);
  });
});

describe('Goodberry', () => {
  const berries = (character: Character) => character.inventory.find((entry) => entry.index === 'goodberry');

  it('makes ten berries for its caster: a Bonus Action and 1 Hit Point each, and what is left is in the pack after the fight', () => {
    const yaren = knowing(hero('yaren', 3), 'goodberry');
    const made = act(field([yaren]), cast('yaren', 'goodberry')).encounter;
    expect(made.combatants.yaren!.items).toMatchObject({ goodberry: 10 });
    expect(made.combatants.yaren!.turn.actions).toBe(0);
    // Unhurt, she has no use for one.
    expect(offered(made, 'yaren', 'goodberry')).toBeUndefined();
    made.combatants.yaren!.hp -= 5;
    expect(offered(made, 'yaren', 'goodberry')).toMatchObject({ name: 'Goodberry', count: 10, cost: 'bonus', rolls: { healing: '1' } });
    const hp = made.combatants.yaren!.hp;
    const eaten = act(made, item('yaren', 'goodberry'));
    expect(eventsOf(eaten.events, 'heal')[0]).toMatchObject({ targetId: 'yaren', amount: 1 });
    expect(eaten.encounter.combatants.yaren).toMatchObject({ hp: hp + 1, items: { goodberry: 9 } });
    expect(eaten.encounter.combatants.yaren!.turn.bonusUsed).toBe(true);
    const after = applyCombatant(yaren, eaten.encounter.combatants.yaren!);
    expect(berries(after)).toEqual({ index: 'goodberry', count: 9 });
    // The day ends with a Long Rest, and the berries with it.
    expect(berries(longRest(after, content).character)).toBeUndefined();
  });

  it('adds to the berries already in the pack', () => {
    const yaren = knowing(carrying('yaren', 3, { goodberry: 3 }), 'goodberry');
    const made = act(field([yaren]), cast('yaren', 'goodberry')).encounter;
    expect(made.combatants.yaren!.items).toMatchObject({ goodberry: 13 });
    expect(berries(applyCombatant(yaren, made.combatants.yaren!))).toEqual({ index: 'goodberry', count: 13 });
    // A fight in which nothing was made leaves the pack as it was.
    expect(berries(applyCombatant(yaren, field([yaren]).combatants.yaren!))).toEqual({ index: 'goodberry', count: 3 });
  });
});

describe('Improvised Weapons', () => {
  const IMPROVISED = 'improvised-weapon';
  const option = (enc: Encounter, id: string) => turnOptions(enc, id).attacks.find((attack) => attack.weapon === IMPROVISED)!;

  it('are always at hand: 1d4 Bludgeoning with no proficiency, thrown 20/60 feet', () => {
    // Lira at level 5: Strength +4, and a Proficiency Bonus of +3 that an Improvised Weapon does not get.
    const enc = onBoard([on(pc(hero('lira', 5)), 3, 4), on(monster('ogre', 'o', 'near'), 4, 4), on(monster('ogre', 'far', 'far'), 12, 4)]);
    const sword = turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!;
    expect(option(enc, 'lira')).toMatchObject({ name: 'Improvised Weapon', attackBonus: sword.attackBonus - 3, damage: '1d4+4', damageType: 'bludgeoning', reach: 5, range: { normal: 20, long: 60 } });
    // The far Ogre stands 45 feet away: further than she walks, within the long range of a throw.
    expect(option(enc, 'lira').targets.map((target) => [target.id, target.how, target.longRange])).toEqual([['o', 'melee', false], ['far', 'ranged', true]]);
    const swung = act(enc, hit('lira', 'o', IMPROVISED), d20s([15], 4));
    expect(eventsOf(swung.events, 'attack')[0]).toMatchObject({ attack: 'Improvised Weapon', kind: 'melee', hit: true });
    expect(parts(swung)).toEqual(['Improvised Weapon 1d4+4 bludgeoning']);
    const thrown = act(enc, hit('lira', 'far', IMPROVISED), d20s([15, 15], 4));
    expect(eventsOf(thrown.events, 'attack')[0]).toMatchObject({ kind: 'ranged', roll: { mode: 'disadvantage' } });
    // It is not among what she carries, so nothing of hers is spent and the game never picks it for her.
    expect(who(enc, 'lira').weapons!.map((carried) => carried.def.index)).not.toContain(IMPROVISED);
  });

  it('are a Tavern Brawler\'s trained weapons', () => {
    const brawler = onBoard([on(pc(hero('lira-brawler', 5)), 3, 4), on(monster('ogre', 'o', 'near'), 4, 4)]);
    const plain = onBoard([on(pc(hero('lira', 5)), 3, 4), on(monster('ogre', 'o', 'near'), 4, 4)]);
    expect(who(brawler, 'lira-brawler').sheet!.feats).toContain('tavern-brawler');
    expect(option(brawler, 'lira-brawler').attackBonus).toBe(option(plain, 'lira').attackBonus + who(plain, 'lira').proficiencyBonus);
  });
});

describe('items in a fight: the potions that change the body, the bead and the dust', () => {
  it('Potion of Giant Strength: the giant\'s Strength for the hour, in the fight and after it', () => {
    const lira = carrying('lira', 5, { 'potion-of-giant-strength-hill': 1, 'potion-of-giant-strength-storm': 1 });
    const own = characterView(lira, content).sheet.abilities.str;
    const enc = field([lira]);
    const before = turnOptions(enc, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!;
    const strong = act(enc, item('lira', 'potion-of-giant-strength-hill')).encounter;
    expect(strong.combatants.lira!.abilities.str).toBe(21);
    expect(effectsOf(strong, 'lira')).toContain('giant-strength');
    const raised = Math.floor((21 - 10) / 2) - Math.floor((enc.combatants.lira!.abilities.str - 10) / 2);
    expect(raised).toBeGreaterThan(0);
    const after = turnOptions(strong, 'lira').attacks.find((attack) => attack.weapon === 'greatsword')!;
    expect(after.attackBonus).toBe(before.attackBonus + raised);
    expect(strong.combatants.lira!.saveBonuses.str).toBe(enc.combatants.lira!.saveBonuses.str + raised);
    // A stronger potion takes the place of the weaker one; the Strength before both is what comes back.
    const stronger = act(turnOf(act(strong, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira'), item('lira', 'potion-of-giant-strength-storm')).encounter;
    expect(stronger.combatants.lira!.abilities.str).toBe(29);
    expect(stronger.combatants.lira!.effects.filter((state) => state.id === 'giant-strength')).toHaveLength(1);
    // After the fight the hour goes on: the sheet has the Strength, and the build is what it was.
    const kept = applyCombatant(lira, strong.combatants.lira!);
    expect(kept.longEffects).toContainEqual({ id: 'giant-strength', score: 21 });
    expect(own).toBeLessThan(21);
    expect(characterView(kept, content).sheet.abilities.str).toBe(21);
    // The next fight begins with it, and it is not for one who is as strong already.
    expect(field([kept]).combatants.lira!.abilities.str).toBe(21);
    const giant = structuredClone(enc);
    giant.combatants.lira!.abilities.str = 21;
    expect(offered(giant, 'lira', 'potion-of-giant-strength-hill')?.targets ?? []).toEqual([]);
  });

  it('Potions of Growth and Diminution: a size larger or smaller, with what Enlarge and Reduce give', () => {
    const enc = field([carrying('lira', 5, { 'potion-of-growth': 1, 'potion-of-diminution': 1 })]);
    const size = enc.combatants.lira!.size;
    const grown = act(enc, item('lira', 'potion-of-growth')).encounter;
    expect(grown.combatants.lira!.size).toBe('large');
    expect(effectsOf(grown, 'lira')).toContain('enlarged');
    expect(grown.combatants.lira!.concentration).toBeUndefined();
    // The one takes the place of the other.
    const shrunk = act(turnOf(act(grown, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira'), item('lira', 'potion-of-diminution')).encounter;
    expect(effectsOf(shrunk, 'lira')).toContain('reduced');
    expect(effectsOf(shrunk, 'lira')).not.toContain('enlarged');
    expect(size).toBe('medium');
    expect(shrunk.combatants.lira!.size).toBe('small');
  });

  it('Potion of Gaseous Form: a mist that flies 10 feet and that weapons hardly hurt', () => {
    const enc = field([carrying('lira', 5, { 'potion-of-gaseous-form': 1 })]);
    const mist = act(enc, item('lira', 'potion-of-gaseous-form')).encounter;
    expect(mist.combatants.lira!.form).toMatchObject({ spell: 'gaseous-form' });
    expect(effectsOf(mist, 'lira')).toContain('gaseous-form');
    expect(mist.combatants.lira!.concentration).toBeUndefined();
    expect(mist.combatants.lira!.turn.movement).toBeLessThanOrEqual(10);
    expect(turnOptions(mist, 'lira').attacks.flatMap((attack) => attack.targets)).toEqual([]);
  });

  it('Bead of Force: 5d4 Force damage to whoever fails a DC 15 Dexterity save within 10 feet of where it lands', () => {
    const enc = field([carrying('lira', 5, { 'bead-of-force': 1 })]);
    expect(offered(enc, 'lira', 'bead-of-force')).toMatchObject({ rolls: { save: { ability: 'dex', dc: 15 }, damage: [{ dice: '5d4', type: 'force' }] } });
    const burst = act(enc, item('lira', 'bead-of-force', 'o2'), d20s([2], 3));
    expect(saveOf(burst)).toMatchObject({ dc: 15, ability: 'dex', success: false });
    expect(eventsOf(burst.events, 'damage')[0]).toMatchObject({ targetId: 'o2', amount: 15 });
    expect(eventsOf(burst.events, 'damage')).toHaveLength(1);
    expect(burst.encounter.combatants.lira!.items!['bead-of-force']).toBe(0);
  });

  it('Bead of Force: the damage is rolled once for everyone the burst catches', () => {
    const enc = arena([pc(carrying('lira', 5, { 'bead-of-force': 1 })), monster('ogre', 'o2', 'far'), monster('ogre', 'o3', 'far')]);
    // Both saves fail, and every d4 shows one more than the last: two rolls of the damage would not come out alike.
    let d4 = 0;
    const burst = act(enc, item('lira', 'bead-of-force', 'o2'), { die: (sides) => (sides === 20 ? 2 : (d4++ % sides) + 1) });
    const dealt = eventsOf(burst.events, 'damage');
    expect(dealt.map((event) => event.targetId).sort()).toEqual(['o2', 'o3']);
    expect(dealt[0]!.amount).toBe(dealt[1]!.amount);
  });

  it('Dust of Disappearance: its user and the friends within 10 feet are Invisible', () => {
    const enc = field([carrying('lira', 5, { 'dust-of-disappearance': 1 }), hero('maren', 5)]);
    const dusted = act(enc, item('lira', 'dust-of-disappearance')).encounter;
    const unseen = (id: string) => dusted.combatants[id]!.conditions.some((state) => state.id === 'invisible');
    expect(unseen('lira')).toBe(true);
    expect(unseen('o1')).toBe(false);
  });
});
