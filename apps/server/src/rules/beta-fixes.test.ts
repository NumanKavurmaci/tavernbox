import { RollExchange, applyCombatant, applyCommand, companionBodies, createCharacter, levelUp, turnOptions, type Character, type CombatCommand, type Combatant, type Decisions, type Encounter, type Rng, type RollRequest } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { describeCombatEvents } from '../describe.ts';
import { field, ground, on, passTo, square, walkTo, who } from './board-helpers.ts';
import { act, arena, cast, code, content, d20s, eventsOf, foe, hero, hit, ids, monster, noDice, parts, pc, turnOf, use, used, type Step } from './helpers.ts';

/** The rules the play test of 27 December found missing or wrong, and that were put right before the beta. */

/** Runs a command and answers what its player is asked about Reactions; the questions come back with what happened. */
function asked(enc: Encounter, command: CombatCommand, dice: Rng, answer: boolean): { requests: RollRequest[]; step: Step } {
  const exchange = new RollExchange();
  const requests: RollRequest[] = [];
  const work = (rng: Rng, decisions: Decisions) => applyCommand(enc, command, rng, decisions);
  for (;;) {
    const outcome = exchange.run(dice, (request) => request.kind === 'reaction', work);
    if (outcome.done) return { requests, step: outcome.value };
    requests.push(outcome.request);
    exchange.answer(answer);
  }
}
const asking = (character: Character, ask: NonNullable<Character['settings']>['ask']): Character => ({ ...character, settings: { ...character.settings, ask } });
const option = (enc: Encounter, id: string, feature: string) => turnOptions(enc, id).features.filter((entry) => entry.feature === feature);
const spell = (enc: Encounter, id: string, index: string) => turnOptions(enc, id).spells.find((entry) => entry.spell === index);

describe('a Versatile weapon', () => {
  const bare = (gear: { shield?: boolean } = {}) => {
    const lira = hero('lira', 6);
    return { ...lira, equipped: { ...lira.equipped, shield: gear.shield ?? false } };
  };

  it('is offered with both hands on it when they are free, and with one behind a Shield', () => {
    const spear = (enc: ReturnType<typeof arena>) => turnOptions(enc, 'lira').attacks.find((entry) => entry.weapon === 'spear')!;
    const free = arena([pc(bare()), monster('ogre', 'o1', 'near')]);
    expect(spear(free)).toMatchObject({ damage: '1d6+5', twoHandedDamage: '1d8+5', bothHands: true });
    const shielded = structuredClone(free);
    shielded.combatants.lira!.hasShield = true;
    expect(spear(shielded).bothHands).toBeUndefined();
    expect(spear(shielded).twoHandedDamage).toBeUndefined();
  });

  it('stays in one hand where Dueling makes that the harder hit', () => {
    const enc = arena([pc(bare()), monster('ogre', 'o1', 'near')]);
    enc.combatants.lira!.sheet!.fightingStyles = ['dueling'];
    expect(turnOptions(enc, 'lira').attacks.find((entry) => entry.weapon === 'spear')).toMatchObject({ damage: '1d6+7', twoHandedDamage: '1d8+5' });
    expect(turnOptions(enc, 'lira').attacks.find((entry) => entry.weapon === 'spear')!.bothHands).toBeUndefined();
  });

  it('strikes with both hands in an Opportunity Attack', () => {
    const enc = arena([pc(bare()), monster('ogre', 'o1', 'near')]);
    const lira = enc.combatants.lira!;
    lira.weapons = lira.weapons!.filter(({ def }) => def.index === 'spear');
    const close = turnOf(act(enc, { type: 'move', actorId: 'lira', toward: 'o1' }).encounter, 'o1');
    const away = act(close, { type: 'move', actorId: 'o1', to: { x: 12, y: 6 } }, d20s([15], 8));
    expect(eventsOf(away.events, 'attack')[0]).toMatchObject({ attackerId: 'lira', attack: 'Spear' });
    expect(parts(away)).toEqual(['Spear 1d8+5 piercing']);
  });

  it('is swung the way the player says', () => {
    const enc = arena([pc(bare()), monster('ogre', 'o1', 'near')]);
    expect(parts(act(enc, hit('lira', 'o1', 'spear', { twoHanded: true }), d20s([15], 3)))[0]).toMatch(/^Spear 1d8/);
    expect(parts(act(enc, hit('lira', 'o1', 'spear'), d20s([15], 3)))[0]).toMatch(/^Spear 1d6/);
  });
});

describe('the forms of a Moon Druid', () => {
  it('grow with its level', () => {
    const top = (level: number) => Math.max(...hero('yaren-moon', level).build.wildShapeForms!.map((form) => content.monster(form)!.challengeRating));
    expect([3, 6, 9, 12, 15, 18].map(top)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('bring what their stat blocks do besides attacking', () => {
    const shaped = (form: string) => act(arena([pc(hero('yaren', 8)), monster('bandit', 'o1', 'near')]), use('yaren', 'wild-shape', { choice: form }), noDice).encounter;
    const snake = passTo(shaped('constrictor-snake'), 'yaren').encounter;
    expect(turnOptions(snake, 'yaren').specials?.map((entry) => entry.action)).toContain('Constrict');
    const held = act(snake, { type: 'special', actorId: 'yaren', action: 'Constrict', targets: ['o1'] }, d20s([2], 2)).encounter;
    expect(ids(who(held, 'o1').conditions)).toEqual(['grappled']);
    const cat = passTo(shaped('panther'), 'yaren').encounter;
    expect(turnOptions(cat, 'yaren').standardActions).toContainEqual({ action: 'disengage', bonus: true });
  });
});

describe('Improved Shadow Step', () => {
  it('can put a Stunning Strike into the blow it lands with', () => {
    const enc = field([on(pc(hero('suna-shadow', 11)), 2, 6), on(monster('ogre', 'o1', 'far'), 8, 6)]);
    expect(option(enc, 'suna-shadow', 'shadow-step').find((entry) => entry.choices)?.choices).toEqual(['focus', 'focus-stun']);
    const stunned = act(enc, use('suna-shadow', 'shadow-step', { choice: 'focus-stun', at: { x: 7, y: 6 }, targets: ['o1'] }), d20s([15, 2, 2], 3));
    expect(ids(who(stunned.encounter, 'o1').conditions)).toContain('stunned');
    expect(who(stunned.encounter, 'suna-shadow').resources!['focus']).toBe(who(enc, 'suna-shadow').resources!['focus']! - 2);
    const plain = act(enc, use('suna-shadow', 'shadow-step', { choice: 'focus', at: { x: 7, y: 6 }, targets: ['o1'] }), d20s([15, 15], 3));
    expect(ids(who(plain.encounter, 'o1').conditions)).not.toContain('stunned');
  });
});

describe('a Paladin and its steed', () => {
  it('are healed together by a spell of level 1 or higher (Life Bond)', () => {
    const aldric = pc({ ...hero('aldric', 5), companions: [{ kind: 'steed', form: 'celestial', level: 2 }] });
    const [steed] = companionBodies(aldric, content);
    const enc = field([on({ ...aldric, hp: 10 }, 2, 6), on({ ...steed!, hp: 5 }, 3, 6), on(monster('ogre', 'o1', 'far'), 12, 6)]);
    const healed = act(enc, cast('aldric', 'cure-wounds', { slotLevel: 1, targets: ['aldric'] }), d20s([], 4));
    const [own, other] = eventsOf(healed.events, 'heal').map(({ amount }) => amount);
    expect(own).toBeGreaterThan(0);
    expect(other).toBe(own);
    expect(who(healed.encounter, steed!.id).hp).toBe(5 + own!);
    // Lay on Hands is no spell.
    const laid = act(enc, use('aldric', 'lay-on-hands', { choice: 'heal', targets: ['aldric'], amounts: [5] }), noDice);
    expect(who(laid.encounter, steed!.id).hp).toBe(5);
  });
});

describe('a Ranger and its beast', () => {
  const me = 'nira-beast';
  const beast = 'nira-beast-beast-of-the-land';
  const hunt = (level: number, change: Partial<Combatant> = {}): Encounter => {
    const ranger = on(pc(hero(me, level)), 2, 6);
    return field([ranger, ...companionBodies(ranger, content).map((body) => on({ ...body, ...change }, 2, 7)), on(monster('ogre', 'o1', 'far'), 8, 6)]);
  };

  it('walks where its Ranger wants it, with no action of anybody', () => {
    const enc = hunt(3);
    const [walk] = option(enc, me, 'beast-walk');
    expect(walk).toMatchObject({ cost: 'free', targets: [beast], teleport: { feet: 40 } });
    expect(walk!.teleport!.only).toContainEqual({ x: 5, y: 7 });
    const moved = act(enc, use(me, 'beast-walk', { at: { x: 5, y: 7 } }), noDice).encounter;
    expect(square(moved, beast)).toEqual({ x: 5, y: 7 });
    expect(who(moved, beast).turn.movement).toBe(25);
    expect(who(moved, me).turn).toMatchObject({ actions: 1, bonusUsed: false });
    expect(code(() => act(moved, use(me, 'beast-walk', { at: { x: 13, y: 12 } }), noDice))).toBe('unreachable');
  });

  it('dashes, disengages, dodges or helps besides what it was bidden to do (Exceptional Training)', () => {
    const enc = hunt(7);
    expect(option(enc, me, 'exceptional-training')).toEqual([]);
    expect(code(() => act(enc, use(me, 'exceptional-training', { choice: 'dodge' }), noDice))).toBe('wrong-time');
    const bidden = act(enc, use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)).encounter;
    expect(option(bidden, me, 'exceptional-training')).toMatchObject([{ cost: 'free', choices: ['dash', 'disengage', 'dodge', 'help'], targets: ['o1'] }]);
    const helped = act(bidden, use(me, 'exceptional-training', { choice: 'help', targets: ['o1'] }), noDice).encounter;
    expect(ids(who(helped, 'o1').effects)).toContain('helped');
    expect(option(helped, me, 'exceptional-training')).toEqual([]);
    const ready = act(bidden, use(me, 'exceptional-training', { choice: 'dodge' }), noDice).encounter;
    expect(ids(who(passTo(ready, 'o1').encounter, beast).effects)).toContain('dodge');
    const far = act(bidden, use(me, 'exceptional-training', { choice: 'dash' }), noDice).encounter;
    expect(who(far, beast).turn.movement).toBe(who(bidden, beast).turn.movement + 40);
    // Before level 7 nobody offers it.
    expect(option(act(hunt(5), use(me, 'beasts-strike', { targets: ['o1'] }), d20s([15], 3)).encounter, me, 'exceptional-training')).toEqual([]);
  });

  it('comes back a minute after a Magic action and a spell slot', () => {
    const start = hunt(5, { hp: 1 });
    const near = act(passTo(start, 'o1').encounter, walkTo('o1', 3, 7), noDice).encounter;
    const slain = passTo(act(near, hit('o1', beast, 'Greatclub'), d20s([19, 19], 8)).encounter, me).encounter;
    expect(who(slain, beast)).toMatchObject({ dead: true, gone: true });
    expect(option(hunt(5), me, 'primal-companion')).toEqual([]);
    expect(option(slain, me, 'primal-companion')).toMatchObject([{ cost: 'action', targets: [beast] }]);
    const called = act(slain, use(me, 'primal-companion', { targets: [beast] }), noDice).encounter;
    expect(who(called, me).slots![0]).toBe(who(slain, me).slots![0]! - 1);
    expect(option(called, me, 'primal-companion')).toEqual([]);
    // The fight ends first: the record has the beast whole again.
    expect(applyCombatant(hero(me, 5), who(called, me), []).companions).toEqual([{ kind: 'primal', form: 'land' }]);
    expect(applyCombatant(hero(me, 5), who(slain, me), []).companions).toMatchObject([{ kind: 'primal', hp: 0 }]);
    // The fight goes on: ten rounds later it stands there.
    who(called, 'o1').hp = who(called, 'o1').hpMax = 1000;
    who(called, me).hp = who(called, me).hpMax = 1000;
    let enc = called;
    for (let round = 0; round < 9; round++) enc = passTo(enc, me, 2).encounter;
    expect(who(enc, beast).dead).toBe(true);
    enc = passTo(enc, me, 2).encounter;
    expect(who(enc, beast)).toMatchObject({ dead: false, hp: 30 });
    expect(who(enc, beast).gone).toBeUndefined();
  });
});

describe("an Assassin's tools", () => {
  it('come with the subclass, for old characters too', () => {
    const before = hero('doran', 2);
    const { subclassId: _thief, ...choices } = hero('doran-assassin', 3).build;
    const grown = levelUp(before, { ...choices, subclassId: 'assassin' }, content);
    expect(ids(grown.inventory.map(({ index }) => ({ id: index })))).toEqual(expect.arrayContaining(['disguise-kit', 'poisoners-kit']));
    expect(createCharacter('a', hero('doran-assassin', 3).build, content).inventory.map(({ index }) => index)).toContain('poisoners-kit');
    const old = pc({ ...hero('doran-assassin', 5), inventory: hero('doran-assassin', 5).inventory.filter(({ index }) => index !== 'poisoners-kit') });
    expect(old.gear).toContain('poisoners-kit');
    expect(pc({ ...hero('doran', 5), inventory: [] }).gear).not.toContain('poisoners-kit');
  });
});

describe('Wormlike Movement', () => {
  it('slips out of a grapple with no action left, for 5 feet of the Speed it would have', () => {
    const enc = arena([pc(hero('kaan-aberrant', 14)), monster('ogre', 'o1', 'near')]);
    const kaan = who(enc, 'kaan-aberrant');
    kaan.effects.push({ id: 'revelation-in-flesh', sourceId: kaan.id, choice: 'worm' });
    kaan.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 14 });
    Object.assign(kaan.turn, { actions: 0, movement: 0, walked: 10 });
    expect(turnOptions(enc, kaan.id)).toMatchObject({ escapes: ['grapple'], slips: ['grapple'] });
    const loose = act(enc, { type: 'escape', actorId: kaan.id, from: 'grapple' }, noDice).encounter;
    expect(ids(who(loose, kaan.id).conditions)).toEqual([]);
    expect(who(loose, kaan.id).turn.movement).toBe(kaan.speed - 15);
    // With the whole Speed walked there is nothing left to slip out with.
    Object.assign(kaan.turn, { walked: kaan.speed });
    expect(turnOptions(enc, kaan.id).escapes).toBeUndefined();
  });
});

describe('Dimension Door', () => {
  it('takes one willing creature within 5 feet along', () => {
    const enc = field([on(pc(hero('tavi', 9)), 2, 6), on(pc(hero('lira', 9)), 2, 7), on(pc(hero('maren', 9)), 2, 10), on(monster('ogre', 'o1', 'far'), 12, 6)]);
    who(enc, 'tavi').sheet!.spells.push({ ...who(enc, 'tavi').sheet!.spells.find(({ level }) => level === 4)!, index: 'dimension-door', name: 'Dimension Door', concentration: false });
    expect(spell(enc, 'tavi', 'dimension-door')?.guests).toEqual(['lira']);
    const gone = act(enc, cast('tavi', 'dimension-door', { slotLevel: 4, at: { x: 10, y: 2 }, targets: ['lira'] }), noDice).encounter;
    expect(square(gone, 'tavi')).toEqual({ x: 10, y: 2 });
    expect(Math.max(Math.abs(square(gone, 'lira').x - 10), Math.abs(square(gone, 'lira').y - 2))).toBe(1);
    expect(code(() => act(enc, cast('tavi', 'dimension-door', { slotLevel: 4, at: { x: 10, y: 2 }, targets: ['maren'] }), noDice))).toBe('invalid-target');
    const alone = act(enc, cast('tavi', 'dimension-door', { slotLevel: 4, at: { x: 10, y: 2 } }), noDice).encounter;
    expect(square(alone, 'lira')).toEqual({ x: 2, y: 7 });
  });
});

describe('Legendary Resistance', () => {
  it('is not wasted on a spell that does nothing to the creature', () => {
    const red = (kind: string) => arena([pc(hero('tavi', 9)), monster(kind, 'd1', 'far')]);
    const fire = (enc: Encounter) => act(enc, cast('tavi', 'fireball', { slotLevel: 3, at: who(enc, 'd1').at!, targets: ['d1'] }), d20s([1], 3));
    const immune = fire(red('adult-red-dragon'));
    expect(used(immune)).not.toContain('Legendary Resistance');
    expect(eventsOf(immune.events, 'damage').every(({ amount }) => amount === 0)).toBe(true);
    expect(used(fire(red('adult-blue-dragon')))).toContain('Legendary Resistance');
  });
});

describe('Energy Redirection', () => {
  it('answers a spell a monster casts at everyone', () => {
    const enc = field([on(monster('mage', 'm1', 'far'), 8, 6), on(pc(hero('zehra', 20)), 3, 6)]);
    const blast = act(enc, cast('m1', 'cone-of-cold', { toward: { x: 3, y: 6 }, targets: ['zehra'] }), d20s([15, 2], 3));
    expect(eventsOf(blast.events, 'damage')[0]).toMatchObject({ targetId: 'zehra' });
    expect(used(blast)).toContain('energy-redirection');
  });
});

describe("a harpy's Luring Song", () => {
  const sung = (faces: number[]) => {
    const enc = field([on(monster('harpy', 'h1', 'far'), 12, 6), on(pc(hero('lira', 5)), 2, 6), on(pc(hero('korg', 5)), 2, 9)]);
    return act(enc, { type: 'special', actorId: 'h1', action: 'Luring Song', targets: ['lira', 'korg'] }, d20s(faces, 3)).encounter;
  };

  it('charms whoever fails the save and draws it to the harpy', () => {
    const enc = sung([2, 19]);
    expect(ids(who(enc, 'lira').conditions)).toEqual(['charmed', 'incapacitated']);
    expect(ids(who(enc, 'korg').conditions)).toEqual([]);
    expect(who(enc, 'h1').concentration).toBe('Luring Song');
    const walked = act(enc, { type: 'end_turn', actorId: 'h1' }, d20s([2, 2, 2], 3));
    expect(square(walked.encounter, 'lira')).toEqual({ x: 8, y: 6 });
    expect(ids(who(walked.encounter, 'lira').conditions)).toContain('charmed');
  });

  it('lets go at a save made at the end of the turn, and when the harpy loses its Concentration', () => {
    const freed = act(sung([2, 19]), { type: 'end_turn', actorId: 'h1' }, d20s([19, 19, 19], 3)).encounter;
    expect(ids(who(freed, 'lira').conditions)).toEqual([]);
    const enc = passTo(sung([2, 19]), 'korg', 2).encounter;
    who(enc, 'h1').hp = 1;
    who(enc, 'korg').at = { x: 11, y: 6 };
    const slain = act(enc, hit('korg', 'h1', who(enc, 'korg').weapons![0]!.def.index), d20s([19, 19], 8)).encounter;
    expect(who(slain, 'h1').dead).toBe(true);
    expect(ids(who(slain, 'lira').conditions)).toEqual([]);
  });

  it('is sung by a harpy the engine plays', () => {
    const enc = field([on(pc(hero('lira', 5)), 2, 6), on(monster('harpy', 'h1', 'far'), 12, 6)]);
    const turn = act(enc, { type: 'end_turn', actorId: 'lira' }, d20s([2, 2, 2, 2, 2, 2], 3));
    expect(turn.encounter.combatants.h1!.actions?.map(({ name }) => name)).toEqual(['Luring Song']);
  });
});

describe("a Valor Bard's die", () => {
  const inspired = (ask: boolean) => {
    const enc = arena([pc(hero('melis-valor', 3)), pc(asking(hero('lira', 3), { 'combat-inspiration': ask })), monster('ogre', 'o1', 'near')]);
    return turnOf(act(enc, use('melis-valor', 'bardic-inspiration', { targets: ['lira'] }), noDice).encounter, 'lira');
  };
  const blow = hit('lira', 'o1', 'greatsword');

  it('is offered once the hit is known, to a player who wants to be asked', () => {
    const yes = asked(inspired(true), blow, d20s([15], 3), true);
    expect(yes.requests.map(({ reaction }) => reaction)).toEqual([{ id: 'combat-inspiration', when: 'struck', by: 'Lira', target: 'Ogre' }]);
    expect(parts(yes.step)).toContain('Combat Inspiration 1d6 slashing');
    const no = asked(inspired(true), blow, d20s([15], 3), false);
    expect(parts(no.step)).not.toContain('Combat Inspiration 1d6 slashing');
    expect(ids(who(no.step.encounter, 'lira').effects)).toContain('inspired');
  });

  it('is not spoken of on a miss, or to a player who does not want to be asked', () => {
    expect(asked(inspired(true), blow, d20s([2], 3), true).requests).toEqual([]);
    const quiet = asked(inspired(false), blow, d20s([15], 3), true);
    expect(quiet.requests).toEqual([]);
    expect(parts(quiet.step)).not.toContain('Combat Inspiration 1d6 slashing');
  });
});

describe('Inspiring Movement', () => {
  const me = 'melis-dance';
  const dancer = (): Character => ({ ...asking(hero(me, 6), { 'inspiring-movement': true }), equipped: { ...hero(me, 6).equipped, armor: undefined } });
  const beset = () => passTo(field([on(pc(dancer()), 4, 6), on(monster('ogre', 'o1', 'near'), 5, 6)]), 'o1').encounter;

  it('asks the Bard before it spends the Reaction', () => {
    const end: CombatCommand = { type: 'end_turn', actorId: 'o1' };
    const yes = asked(beset(), end, d20s([15, 15], 3), true);
    expect(yes.requests.map(({ reaction }) => reaction)).toEqual([expect.objectContaining({ id: 'inspiring-movement', when: 'ended', by: 'Ogre' })]);
    expect(used(yes.step)).toContain('inspiring-movement');
    const no = asked(beset(), end, d20s([15, 15], 3), false);
    expect(used(no.step)).not.toContain('inspiring-movement');
    expect(square(no.step.encounter, me)).toEqual({ x: 4, y: 6 });
  });
});

describe("a Champion's Remarkable Athlete", () => {
  it('moves half its Speed after a Critical Hit without an Opportunity Attack, and not a foot more', () => {
    const enc = field([on(pc(hero('lira', 5)), 4, 6), on(monster('ogre', 'o1', 'near'), 5, 6)]);
    const struck = act(enc, hit('lira', 'o1', 'greatsword'), d20s([20], 1));
    expect(used(struck)).toContain('remarkable-athlete');
    const near = act(struck.encounter, walkTo('lira', 2, 6), d20s([15, 15], 3));
    expect(eventsOf(near.events, 'attack')).toEqual([]);
    expect(ids(who(near.encounter, 'lira').effects)).toContain('disengage');
    // The 15 feet are walked: back beside the ogre and away again, it strikes.
    const spent = act(act(near.encounter, walkTo('lira', 3, 6), d20s([15, 15], 3)).encounter, walkTo('lira', 4, 6), d20s([15, 15], 3));
    expect(ids(who(spent.encounter, 'lira').effects)).not.toContain('disengage');
    expect(used(act(enc, hit('lira', 'o1', 'greatsword'), d20s([15], 1)))).not.toContain('remarkable-athlete');
  });
});

describe('Tactical Mind in a fight', () => {
  const grappled = (ask?: boolean) => {
    const enc = field([on(pc(ask === undefined ? hero('lira', 5) : asking(hero('lira', 5), { autoTacticalMind: ask })), 4, 6), on(monster('ogre', 'o1', 'near'), 5, 6)]);
    who(enc, 'lira').conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'o1', escapeDc: 18 });
    return enc;
  };
  const winds = (enc: Encounter) => who(enc, 'lira').resources!['second-wind'];
  const escape: CombatCommand = { type: 'escape', actorId: 'lira', from: 'grapple' };

  it('turns a failed check, and keeps the use where even the die is not enough', () => {
    const enc = grappled();
    const turned = act(enc, escape, d20s([8], 10));
    expect(ids(who(turned.encounter, 'lira').conditions)).toEqual([]);
    expect(winds(turned.encounter)).toBe(winds(enc)! - 1);
    const short = act(enc, escape, d20s([8], 1));
    expect(ids(who(short.encounter, 'lira').conditions)).toEqual(['grappled']);
    expect(winds(short.encounter)).toBe(winds(enc));
  });

  it('asks a player who wants to be asked', () => {
    const no = asked(grappled(true), escape, d20s([8], 10), false);
    expect(no.requests.map(({ reaction }) => reaction?.id)).toEqual(['autoTacticalMind']);
    expect(ids(who(no.step.encounter, 'lira').conditions)).toEqual(['grappled']);
  });
});

describe('spells whose area is moved on a later turn', () => {
  it("a Shadow Monk's Darkness goes along for free, once a turn", () => {
    const enc = field([on(pc(hero('suna-shadow', 5)), 2, 6), on(monster('ogre', 'o1', 'far'), 12, 6)]);
    const dark = act(enc, cast('suna-shadow', 'darkness', { free: true, at: { x: 6, y: 6 } }), noDice).encounter;
    expect(spell(dark, 'suna-shadow', 'darkness')?.again).toBeUndefined();
    const later = passTo(dark, 'suna-shadow').encounter;
    expect(spell(later, 'suna-shadow', 'darkness')).toMatchObject({ again: true, time: 'free' });
    const before = who(later, 'suna-shadow').resources!['focus'];
    const moved = act(later, cast('suna-shadow', 'darkness', { at: { x: 9, y: 6 } }), noDice).encounter;
    expect(who(moved, 'suna-shadow')).toMatchObject({ concentration: 'darkness', turn: { actions: 1, bonusUsed: false } });
    expect(who(moved, 'suna-shadow').resources!['focus']).toBe(before);
    expect(moved.hazards ?? moved.barriers ?? moved.lights).not.toEqual(later.hazards ?? later.barriers ?? later.lights);
    expect(spell(moved, 'suna-shadow', 'darkness')?.again).toBeUndefined();
  });

  it('the pack of Conjure Animals follows once its caster has walked', () => {
    const nira = on(pc(hero('nira', 9)), 2, 6);
    const enc = field([nira, on(monster('ogre', 'o1', 'far'), 12, 6)]);
    const called = passTo(act(enc, cast('nira', 'conjure-animals', { slotLevel: 3, at: { x: 5, y: 6 } }), noDice).encounter, 'nira').encounter;
    expect(spell(called, 'nira', 'conjure-animals')?.again).toBeUndefined();
    expect(code(() => act(called, cast('nira', 'conjure-animals', { at: { x: 7, y: 6 } }), noDice))).toBe('walk-first');
    const walked = act(called, walkTo('nira', 3, 6), noDice).encounter;
    expect(spell(walked, 'nira', 'conjure-animals')).toMatchObject({ again: true, time: 'free' });
    const moved = act(walked, cast('nira', 'conjure-animals', { at: { x: 7, y: 6 } }), noDice).encounter;
    expect(who(moved, 'nira').slots).toEqual(who(walked, 'nira').slots);
  });
});

describe('a spell known from two places', () => {
  it('can be cast for free from each of them', () => {
    const maren = hero('maren-war', 6);
    const twice = { ...maren, build: { ...maren.build, backgroundFeat: { ...maren.build.backgroundFeat!, list: 'cleric' as const, cantrips: ['sacred-flame', 'light'], spell: 'shield-of-faith' } } };
    const enc = arena([pc(twice), monster('ogre', 'o1', 'near')]);
    const uses = (at: Encounter) => ({ ...who(at, 'maren-war').resources });
    const first = act(enc, cast('maren-war', 'shield-of-faith', { free: true, targets: ['maren-war'] }), noDice).encounter;
    const spent = Object.keys(uses(enc)).filter((pool) => uses(enc)[pool] !== uses(first)[pool]);
    who(first, 'maren-war').turn.bonusUsed = false;
    const second = act(first, cast('maren-war', 'shield-of-faith', { free: true, targets: ['maren-war'] }), noDice).encounter;
    const then = Object.keys(uses(first)).filter((pool) => uses(first)[pool] !== uses(second)[pool]);
    expect(spent).toHaveLength(1);
    expect(then).toHaveLength(1);
    expect(then).not.toEqual(spent);
    expect(who(second, 'maren-war').slots).toEqual(who(enc, 'maren-war').slots);
  });
});

describe('Lesser and Greater Restoration', () => {
  it('offer what somebody suffers from, and lift what the target has', () => {
    const enc = arena([pc(hero('maren', 9)), pc(hero('lira', 9)), monster('ogre', 'o1', 'near')]);
    who(enc, 'lira').conditions.push({ id: 'poisoned', source: 'venom' });
    who(enc, 'maren').sheet!.spells.push({ ...who(enc, 'maren').sheet!.spells.find(({ level }) => level === 2)!, index: 'lesser-restoration', name: 'Lesser Restoration', concentration: false });
    expect(spell(enc, 'maren', 'lesser-restoration')?.choices).toEqual(['poisoned']);
    const healed = act(enc, cast('maren', 'lesser-restoration', { slotLevel: 2, targets: ['lira'], choice: 'blinded' }), noDice).encounter;
    expect(ids(who(healed, 'lira').conditions)).toEqual([]);
  });
});

describe('what the table is told', () => {
  it('names the creature that forces a save, whoever has the turn', () => {
    const enc = arena([pc(hero('lira', 11)), pc(hero('maren', 11)), monster('lich', 'm', 'near')]);
    const dreaded = who(enc, 'm');
    dreaded.legendaryWish = 'Frightening Gaze';
    const exchange = new RollExchange();
    const outcome = exchange.run(d20s([]), (request) => request.kind === 'save', (rng, decisions) => applyCommand(enc, { type: 'end_turn', actorId: 'lira' }, rng, decisions));
    expect(outcome.done ? undefined : outcome.request).toMatchObject({ kind: 'save', by: dreaded.name });
  });

  it('says that a spell does nothing to whoever a globe shields', () => {
    const maker = structuredClone(pc(hero('tavi', 11)));
    maker.sheet!.spells.push({ ...maker.sheet!.spells[0]!, index: 'globe-of-invulnerability', name: 'Globe of Invulnerability', level: 6, school: 'abjuration', freeCast: undefined } as never);
    const enc = act(field([on(maker, 2, 6), on(pc(hero('lira', 11)), 3, 6), on(foe(hero('kaan', 11)), 9, 6)]), cast('tavi', 'globe-of-invulnerability', { slotLevel: 6 })).encounter;
    const thrown = act(turnOf(enc, 'kaan'), cast('kaan', 'scorching-ray', { slotLevel: 2, targets: ['lira', 'lira', 'lira'] }), noDice);
    expect(eventsOf(thrown.events, 'unaffected')).toEqual([{ type: 'unaffected', targetId: 'lira', by: 'spell', source: 'scorching-ray' }]);
    expect(describeCombatEvents(thrown.events, thrown.encounter, 'tr')).toContain('Scorching Ray, Lira üzerinde etkisiz: bulunduğu yere ulaşamıyor.');
  });

  it("tells the die a friend took off an enemy's roll, and keeps the enemy's own bonus", () => {
    const enc = arena([pc(hero('melis', 5)), pc(hero('lira', 5)), monster('ogre', 'o1', 'near')]);
    const roll = { rolls: [15], natural: 15, modifier: 6, extra: [{ label: 'Cutting Words', value: -5 }, { label: 'Bonus', value: 2 }], total: 18, mode: 'normal', advantage: [], disadvantage: [] } as const;
    const [line] = describeCombatEvents([{ type: 'attack', attackerId: 'o1', targetId: 'lira', weapon: 'Greatclub', roll, armorClass: 18, hit: true, critical: false } as never], enc, 'tr');
    expect(line).toContain('d20 15 - 5 Cutting Words + gizli bonus');
    expect(line).not.toContain('Bonus +');
  });

  it("shows the Hit Points of an Abjurer's ward to the party, and of no enemy's", () => {
    const enc = arena([pc(hero('tavi-abjurer', 5)), foe({ ...hero('tavi-abjurer', 5), id: 'rival' } as Character)]);
    const [mine, theirs] = ['tavi-abjurer', 'rival'].map((id) => combatView(enc).combatants.find((one) => one.id === id)!);
    expect(mine!.ward).toBe(who(enc, 'tavi-abjurer').resources!['arcane-ward']);
    expect(mine!.ward).toBeGreaterThan(0);
    expect(theirs).not.toHaveProperty('ward');
  });
});
