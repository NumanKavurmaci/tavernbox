import { autoTurn, currentId, monsterCombatant, seededRng, type CombatCommand, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { buildGmTools } from '../gm/tools.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { act, arena, cast, code, content, d20s, engaged, eventsOf, hero, hit, melee, monster, parts, pc, saveOf, stand, turnOf, used } from './helpers.ts';

/**
 * What monsters do besides plain attack rolls, read from the SRD stat blocks:
 * riders on a hit, special actions with a saving throw, Recharge, traits, and
 * the enemy turn that puts them to use.
 */

const special = (actorId: string, action: string, ...targets: string[]): CombatCommand => ({ type: 'special', actorId, action, targets });
const of = (enc: Encounter, id: string): Combatant => enc.combatants[id]!;
const conditions = (enc: Encounter, id: string): string[] => of(enc, id).conditions.map((state) => state.id).sort();
const effects = (enc: Encounter, id: string): string[] => of(enc, id).effects.map((state) => state.id);
/** A monster that acts first, with the heroes in its zone. */
const versus = (index: string, heroes: Combatant[], zone = 'near'): Encounter => arena([monster(index, 'm', zone), ...heroes]);
const lira = (zone = 'near'): Combatant => pc(hero('lira', 5), zone);
const korg = (zone = 'near'): Combatant => pc(hero('korg', 5), zone);

describe('what a hit does besides damage', () => {
  it('knocks Prone a creature that is small enough', () => {
    const step = act(versus('winter-wolf', [lira()]), hit('m', 'lira', 'Bite'), d20s([15]));
    expect(conditions(step.encounter, 'lira')).toEqual(['prone']);
    // An ogre is Large, which a winter wolf's bite still topples; a giant crocodile is not.
    const big = act(arena([monster('winter-wolf', 'm', 'near'), { ...monster('giant-crocodile', 'c', 'near'), side: 'party' }]), hit('m', 'c', 'Bite'), d20s([15]));
    expect(conditions(big.encounter, 'c')).toEqual([]);
  });

  it('grapples, and what holds "until the grapple ends" goes when the creature breaks free', () => {
    const bitten = act(versus('giant-crocodile', [lira()]), hit('m', 'lira', 'Bite'), d20s([15])).encounter;
    expect(conditions(bitten, 'lira')).toEqual(['grappled', 'restrained']);
    expect(of(bitten, 'lira').conditions.find((state) => state.id === 'grappled')).toMatchObject({ source: 'grapple', sourceId: 'm', escapeDc: 15 });
    const held = turnOf(bitten, 'lira');
    expect(conditions(act(held, { type: 'escape', actorId: 'lira' }, d20s([2])).encounter, 'lira')).toEqual(['grappled', 'restrained']);
    expect(conditions(act(held, { type: 'escape', actorId: 'lira' }, d20s([19])).encounter, 'lira')).toEqual([]);
  });

  it('hits harder after a charge', () => {
    const far = arena([monster('boar', 'm', 'far'), lira()]);
    const charged = act(act(far, { type: 'move', actorId: 'm', toward: 'lira' }).encounter, hit('m', 'lira', 'Gore'), d20s([18]));
    expect(eventsOf(charged.events, 'damage').map((event) => event.parts.map((part) => part.dice))).toEqual([['1d6+1'], ['1d6']]);
    expect(conditions(charged.encounter, 'lira')).toEqual(['prone']);
    const standing = act(versus('boar', [lira()]), hit('m', 'lira', 'Gore'), d20s([18]));
    expect(eventsOf(standing.events, 'damage')).toHaveLength(1);
    expect(conditions(standing.encounter, 'lira')).toEqual([]);
  });

  it('deals the damage the stat block gives for Advantage or for being Bloodied', () => {
    const prone = structuredClone(versus('goblin-warrior', [lira()]));
    prone.combatants.lira!.conditions.push({ id: 'prone', source: 'test' });
    const flanked = act(engaged(prone, 'm', 'lira'), hit('m', 'lira', 'Scimitar'), d20s([15, 16]));
    expect(parts(flanked)).toEqual(['Scimitar 1d6+2 slashing', 'Scimitar 1d4 slashing']);
    expect(parts(act(versus('goblin-warrior', [lira()]), hit('m', 'lira', 'Scimitar'), d20s([18])))).toEqual(['Scimitar 1d6+2 slashing']);

    const swarm = versus('swarm-of-rats', [lira()]);
    expect(parts(act(swarm, hit('m', 'lira', 'Bites'), d20s([18])))).toEqual(['Bites 2d4 piercing']);
    const thinned = structuredClone(swarm);
    thinned.combatants.m!.hp = 7;
    expect(parts(act(thinned, hit('m', 'lira', 'Bites'), d20s([18])))).toEqual(['Bites 1d4 piercing']);
  });

  it('asks for a save before a condition that has one, and the condition ends when the stat block says', () => {
    const ghoul = versus('ghoul', [lira()]);
    const resisted = act(ghoul, hit('m', 'lira', 'Claw'), d20s([18, 15]));
    expect(saveOf(resisted)).toMatchObject({ ability: 'con', dc: 10, success: true });
    expect(conditions(resisted.encounter, 'lira')).toEqual([]);
    const struck = act(ghoul, hit('m', 'lira', 'Claw'), d20s([18, 2])).encounter;
    expect(conditions(struck, 'lira')).toEqual(['paralyzed']);
    // Paralyzed until the end of her next turn: she loses it, and is free when the ghoul acts again.
    expect(conditions(turnOf(act(struck, { type: 'end_turn', actorId: 'm' }).encounter, 'm'), 'lira')).toEqual([]);
  });

  it('lowers the Hit Point maximum by the damage of a Life Drain', () => {
    const before = versus('specter', [lira()]);
    const drained = act(before, hit('m', 'lira', 'Life Drain'), d20s([18], 3)).encounter;
    const lost = of(before, 'lira').hp - of(drained, 'lira').hp;
    expect(lost).toBe(6);
    expect(of(drained, 'lira').hpMax).toBe(of(before, 'lira').hpMax - lost);
  });

  it('pulls a creature across to the monster, pushes one away, and sets one alight', () => {
    // From 20 feet away the harpoon pulls her 15 feet: up to the Merrow, which stays where it is.
    const hooked = act(arena([{ ...monster('merrow', 'm', 'near'), speed: 0, at: { x: 7, y: 6 } }, lira()]), hit('m', 'lira', 'Harpoon'), d20s([18])).encounter;
    expect(of(hooked, 'lira').at).toEqual({ x: 6, y: 6 });
    expect(melee(hooked, 'lira')).toEqual(['m']);

    const shoved = act(versus('satyr', [lira()]), hit('m', 'lira', 'Hooves'), d20s([18])).encounter;
    expect(melee(shoved, 'lira')).toEqual([]);

    const lit = act(versus('magmin', [lira()]), hit('m', 'lira', 'Touch'), d20s([18])).encounter;
    expect(effects(lit, 'lira')).toContain('burning');
    const burned = act(lit, { type: 'end_turn', actorId: 'm' }, d20s([], 3));
    expect(eventsOf(burned.events, 'damage').map((event) => [event.source, event.amount])).toEqual([['Burning', 3]]);
    // It burns once: the flames are out by the end of her turn.
    expect(effects(act(burned.encounter, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira')).not.toContain('burning');
  });

  it('marks its target for the next attack, or spoils the target\'s own', () => {
    const bitten = act(versus('worg', [lira(), korg()]), hit('m', 'lira', 'Bite'), d20s([18])).encounter;
    expect(effects(bitten, 'lira')).toContain('marked');
    const ettin = act(versus('ettin', [lira()]), hit('m', 'lira', 'Morningstar'), d20s([18])).encounter;
    expect(effects(ettin, 'lira')).toContain('sapped');
  });
});

describe('special actions', () => {
  it('breathes on everyone it catches: each saves, a success halves, and the breath is spent', () => {
    const wolf = versus('winter-wolf', [lira(), korg()]);
    const breath = act(wolf, special('m', 'Cold Breath', 'lira', 'korg'), d20s([3, 18], 4));
    expect(used(breath)).toEqual(['Cold Breath']);
    expect(eventsOf(breath.events, 'save').map((event) => [event.combatantId, event.ability, event.dc, event.success])).toEqual([
      ['lira', 'con', 12, false],
      ['korg', 'con', 12, true],
    ]);
    expect(eventsOf(breath.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([
      ['lira', 16],
      ['korg', 8],
    ]);
    expect(of(breath.encounter, 'm').turn.actions).toBe(0);
    expect(of(breath.encounter, 'm').resources).toEqual({ 'special:Cold Breath': 0 });
  });

  it('gets a Recharge action back on a d6 at the start of its turn', () => {
    const spent = act(versus('winter-wolf', [lira()]), special('m', 'Cold Breath', 'lira'), d20s([3], 4)).encounter;
    const again = (d6: number): Encounter => act(turnOf(act(spent, { type: 'end_turn', actorId: 'm' }).encounter, 'lira'), { type: 'end_turn', actorId: 'lira' }, d20s([], d6)).encounter;
    expect(currentId(again(4))).toBe('m');
    expect(code(() => act(again(4), special('m', 'Cold Breath', 'lira'), d20s([3], 4)))).toBe('no-uses');
    expect(used(act(again(5), special('m', 'Cold Breath', 'lira'), d20s([3], 4)))).toEqual(['Cold Breath']);
  });

  it('checks who a special action can reach', () => {
    const wolf = arena([monster('winter-wolf', 'm', 'near'), lira(), korg('far')]);
    // Its 15-foot Cone cannot be turned to catch a creature 35 feet away.
    expect(code(() => act(wolf, special('m', 'Cold Breath', 'korg'), d20s([3])))).toBe('no-aim');
    expect(code(() => act(wolf, special('m', 'Cold Breath', 'lira', 'korg'), d20s([3, 3])))).toBe('no-aim');
    expect(code(() => act(wolf, special('m', 'Tail Sweep', 'lira'), d20s([3])))).toBe('no-action');
    expect(code(() => act(arena([lira(), monster('winter-wolf', 'm', 'near')]), special('lira', 'Cold Breath', 'm'), d20s([3])))).toBe('no-action');
    // A chuul's tentacles only reach what its pincers hold.
    expect(code(() => act(versus('chuul', [lira()]), special('m', 'Paralyzing Tentacles', 'lira'), d20s([3])))).toBe('invalid-target');
  });

  it('works a special action into Multiattack in place of one attack', () => {
    const step = act(versus('gladiator', [lira()]), { type: 'multiattack', actorId: 'm', targetId: 'lira' }, d20s([3, 2, 2, 2, 2]));
    expect(used(step)).toEqual(['Shield Bash']);
    expect(saveOf(step)).toMatchObject({ ability: 'str', dc: 15 });
    expect(eventsOf(step.events, 'attack')).toHaveLength(2);
    expect(conditions(step.encounter, 'lira')).toEqual(['prone']);
  });

  it('adds a special action to Multiattack: a chuul paralyzes what its pincers hold', () => {
    const step = act(versus('chuul', [lira()]), { type: 'multiattack', actorId: 'm', targetId: 'lira' }, d20s([18, 18, 2]));
    expect(eventsOf(step.events, 'attack')).toHaveLength(2);
    expect(used(step)).toEqual(['Paralyzing Tentacles']);
    expect(conditions(step.encounter, 'lira')).toEqual(['grappled', 'paralyzed', 'poisoned']);
    // She repeats the save at the end of each of her turns; a success ends the poison and the paralysis with it.
    const next = act(step.encounter, { type: 'end_turn', actorId: 'm' }, d20s([19]));
    expect(conditions(next.encounter, 'lira')).toEqual(['grappled']);
    // Nothing held, nothing to use the tentacles on.
    const missed = act(versus('chuul', [lira()]), { type: 'multiattack', actorId: 'm', targetId: 'lira' }, d20s([2, 2]));
    expect(used(missed)).toEqual([]);
  });

  it('drops a weakened creature that fails against a Death Glare', () => {
    const scared = structuredClone(arena([monster('sea-hag', 'm', 'near'), lira(), korg()]));
    for (const id of ['lira', 'korg']) scared.combatants[id]!.conditions.push({ id: 'frightened', source: 'test' });
    scared.combatants.lira!.hp = 18;
    expect(of(act(scared, special('m', 'Death Glare', 'lira'), d20s([2])).encounter, 'lira').hp).toBe(0);
    expect(of(act(scared, special('m', 'Death Glare', 'lira'), d20s([19])).encounter, 'lira').hp).toBe(18);
    const hurt = act(scared, special('m', 'Death Glare', 'korg'), d20s([2], 4));
    expect(parts(hurt)).toEqual(['Death Glare 3d8 psychic']);
    expect(of(hurt.encounter, 'korg').hp).toBe(of(scared, 'korg').hp - 12);
  });
});

describe('what happens by itself', () => {
  it('burns whoever is next to a Fire Aura at the end of its turn', () => {
    const azer = engaged(versus('azer-sentinel', [lira(), korg('far')]), 'm', 'lira');
    const step = act(azer, { type: 'end_turn', actorId: 'm' }, d20s([], 4));
    expect(used(step)).toEqual(['Fire Aura']);
    expect(eventsOf(step.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['lira', 4]]);
  });

  it('bursts when it dies, on those next to it', () => {
    const magmin = structuredClone(engaged(arena([lira(), monster('magmin', 'm', 'near'), korg('far')]), 'm', 'lira'));
    magmin.combatants.m!.hp = 1;
    const step = act(magmin, hit('lira', 'm', 'greatsword'), d20s([18, 3], 4));
    expect(of(step.encounter, 'm').dead).toBe(true);
    expect(used(step)).toEqual(['Death Burst']);
    expect(saveOf(step)).toMatchObject({ combatantId: 'lira', ability: 'dex', dc: 11, success: false });
    expect(eventsOf(step.events, 'damage').at(-1)).toMatchObject({ targetId: 'lira', source: 'Death Burst', amount: 8 });
  });

  it('regenerates at the start of its turn, unless fire or acid has just seared it', () => {
    const troll = structuredClone(arena([monster('troll', 'm', 'near'), pc(hero('tavi', 5))]));
    troll.combatants.m!.hp = 50;
    const round = (enc: Encounter): Encounter => turnOf(act(enc, { type: 'end_turn', actorId: 'm' }).encounter, 'm');
    expect(of(round(troll), 'm').hp).toBe(65);
    const scorched = act(turnOf(troll, 'tavi'), cast('tavi', 'fire-bolt', { targets: ['m'] }), d20s([18], 5)).encounter;
    expect(effects(scorched, 'm')).toContain('no-regeneration');
    const after = turnOf(scorched, 'm');
    expect(of(after, 'm').hp).toBe(of(scorched, 'm').hp);
    // The turn after that it knits again.
    expect(of(round(after), 'm').hp).toBe(of(scorched, 'm').hp + 15);
  });
});

describe('monster traits', () => {
  it('gives Pack Tactics Advantage when an ally stands next to the target', () => {
    const pack = arena([monster('winter-wolf', 'm', 'near'), monster('winter-wolf', 'n', 'near'), lira()]);
    const alone = act(pack, hit('m', 'lira', 'Bite'), d20s([15]));
    expect(eventsOf(alone.events, 'attack')[0]!.roll.advantage).toEqual([]);
    const together = act(engaged(pack, 'n', 'lira'), hit('m', 'lira', 'Bite'), d20s([15, 4]));
    expect(eventsOf(together.events, 'attack')[0]!.roll.advantage).toEqual(['Pack Tactics']);
  });

  it('plays Blood Frenzy, Bloodied Frenzy and Blurred Form', () => {
    const sahuagin = structuredClone(versus('sahuagin-warrior', [lira()]));
    sahuagin.combatants.lira!.hp -= 1;
    expect(eventsOf(act(sahuagin, hit('m', 'lira', 'Claw'), d20s([15, 4])).events, 'attack')[0]!.roll.advantage).toEqual(['Blood Frenzy']);

    const berserker = structuredClone(versus('berserker', [lira()]));
    berserker.combatants.m!.hp = 10;
    expect(eventsOf(act(berserker, hit('m', 'lira', 'Greataxe'), d20s([15, 4])).events, 'attack')[0]!.roll.advantage).toEqual(['Bloodied Frenzy']);

    const mephit = arena([lira(), monster('steam-mephit', 'm', 'near')]);
    expect(eventsOf(act(mephit, hit('lira', 'm', 'greatsword'), d20s([15, 4])).events, 'attack')[0]!.roll.disadvantage).toEqual(['Blurred Form']);
  });

  it('keeps a zombie standing on a Constitution save, but not against Radiant damage', () => {
    const zombie = structuredClone(arena([lira(), monster('zombie', 'm', 'near')]));
    zombie.combatants.m!.hp = 3;
    const stands = act(zombie, hit('lira', 'm', 'greatsword'), d20s([15, 19], 2));
    expect(used(stands)).toEqual(['Undead Fortitude']);
    expect(of(stands.encounter, 'm')).toMatchObject({ hp: 1, dead: false });
    expect(of(act(zombie, hit('lira', 'm', 'greatsword'), d20s([15, 2], 2)).encounter, 'm').dead).toBe(true);

    const holy = structuredClone(arena([pc(hero('maren', 5)), monster('zombie', 'm', 'near')]));
    holy.combatants.m!.hp = 3;
    const burned = act(holy, cast('maren', 'sacred-flame', { targets: ['m'] }), d20s([2], 4));
    expect(of(burned.encounter, 'm').dead).toBe(true);
    expect(used(burned)).toEqual([]);
  });

  it('turns a failed save with Legendary Resistance, while it lasts', () => {
    const aboleth = arena([pc(hero('tavi', 5)), monster('aboleth', 'm', 'far')]);
    const step = act(aboleth, cast('tavi', 'fireball', { targets: ['m'] }), d20s([2], 3));
    expect(used(step)).toEqual(['Legendary Resistance']);
    expect(eventsOf(step.events, 'save').map((event) => event.success)).toEqual([false, true]);
    expect(eventsOf(step.events, 'damage')[0]!.adjustments).toContain('halved');
    expect(of(step.encounter, 'm').resources).toMatchObject({ 'legendary-resistance': 2 });
  });

  it('gives Magic Resistance Advantage on saves against spells', () => {
    const satyr = arena([pc(hero('tavi', 5)), monster('satyr', 'm', 'far')]);
    expect(saveOf(act(satyr, cast('tavi', 'fireball', { targets: ['m'] }), d20s([2, 3], 3))).roll!.advantage).toEqual(['Magic Resistance']);
  });

  it('parries a melee hit that its Reaction can turn, and a pirate captain strikes back', () => {
    const gladiator = engaged(arena([lira(), monster('gladiator', 'm', 'near')]), 'lira', 'm');
    // Lira hits Armor Class 16 on a 9 with her +7; the parry adds 3.
    const parried = act(gladiator, hit('lira', 'm', 'greatsword'), d20s([10]));
    expect(used(parried)).toEqual(['Parry']);
    expect(eventsOf(parried.events, 'attack')[0]!.hit).toBe(false);
    expect(of(parried.encounter, 'm').reactionUsed).toBe(true);
    expect(used(act(gladiator, hit('lira', 'm', 'greatsword'), d20s([14])))).toEqual([]);

    const captain = engaged(arena([lira(), monster('pirate-captain', 'm', 'near')]), 'lira', 'm');
    const riposte = act(captain, hit('lira', 'm', 'greatsword'), d20s([11, 18]));
    expect(used(riposte)).toEqual(['Riposte']);
    expect(eventsOf(riposte.events, 'attack').map((event) => [event.attackerId, event.attack])).toEqual([
      ['lira', 'Greatsword'],
      ['m', 'Rapier'],
    ]);
  });

  it('flies out of melee without drawing an Opportunity Attack', () => {
    const gargoyle = engaged(versus('gargoyle', [lira()]), 'm', 'lira');
    expect(eventsOf(act(gargoyle, { type: 'move', actorId: 'm', to: { x: 9, y: 6 } }).events, 'attack')).toHaveLength(0);
    const ogre = engaged(versus('ogre', [lira()]), 'm', 'lira');
    expect(eventsOf(act(ogre, { type: 'move', actorId: 'm', to: { x: 9, y: 6 } }, d20s([2])).events, 'attack')).toHaveLength(1);
  });

  it('heals a shambling mound that lightning strikes', () => {
    const mound = structuredClone(arena([pc(hero('yaren', 5)), monster('shambling-mound', 'm', 'far')]));
    mound.combatants.m!.hp = 60;
    const step = act(mound, cast('yaren', 'lightning-bolt', { targets: ['m'] }), d20s([2], 3));
    expect(eventsOf(step.events, 'heal')[0]).toMatchObject({ targetId: 'm', source: 'Absorption', amount: 24 });
    expect(of(step.encounter, 'm').hp).toBe(84);
  });

  it('lets an assassin slip a Dexterity save for half, and keeps an invisible stalker unseen', () => {
    const assassin = arena([pc(hero('tavi', 5)), monster('assassin', 'm', 'far')]);
    expect(eventsOf(act(assassin, cast('tavi', 'fireball', { targets: ['m'] }), d20s([19], 3)).events, 'damage')).toHaveLength(0);
    expect(eventsOf(act(assassin, cast('tavi', 'fireball', { targets: ['m'] }), d20s([1], 3)).events, 'damage')[0]!.adjustments).toContain('halved');
    expect(conditions(versus('invisible-stalker', [lira()]), 'm')).toEqual(['invisible']);
  });
});

describe('monster spells', () => {
  const tavi = (zone = 'near'): Combatant => pc(hero('tavi', 5), zone);
  const spells = (step: { events: readonly unknown[] }): string[] => eventsOf(step.events as never, 'spell').map((event) => `${event.casterId} ${event.spell}`);

  it('casts from the stat block: no spell slot, the printed save DC, a count for the day', () => {
    const mage = versus('mage', [lira(), korg()]);
    const cone = act(mage, cast('m', 'cone-of-cold', { targets: ['lira', 'korg'] }), d20s([3, 18], 2));
    expect(eventsOf(cone.events, 'spell')[0]).toMatchObject({ casterId: 'm', spell: 'cone-of-cold', slotLevel: 0 });
    expect(eventsOf(cone.events, 'save').map((event) => [event.ability, event.dc, event.success])).toEqual([
      ['con', 14, false],
      ['con', 14, true],
    ]);
    expect(eventsOf(cone.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([
      ['lira', 16],
      ['korg', 8],
    ]);
    expect(of(cone.encounter, 'm').resources).toMatchObject({ 'spell:cone-of-cold': 0 });
    expect(of(cone.encounter, 'm').turn.actions).toBe(0);
    expect(code(() => act(turnOf(cone.encounter, 'm'), cast('m', 'cone-of-cold', { targets: ['lira'] }), d20s([3], 2)))).toBe('no-uses');
    expect(code(() => act(mage, cast('m', 'lightning-bolt', { targets: ['lira'] }), d20s([3], 2)))).toBe('unknown-spell');
    // A Reaction spell is not cast on its own turn.
    expect(code(() => act(mage, cast('m', 'shield'), d20s([3])))).toBe('unknown-spell');
  });

  it('casts a spell at the level the stat block gives', () => {
    // A lich's Fireball is the level 5 version: 10d6.
    const lich = versus('lich', [lira()]);
    expect(parts(act(lich, cast('m', 'fireball', { targets: ['lira'] }), d20s([3], 1)))).toEqual(['Fireball 10d6 fire']);
  });

  it('answers a hit with Shield while its castings last', () => {
    const mage = engaged(arena([lira(), monster('mage', 'm', 'near')]), 'lira', 'm');
    // Lira's +7 meets Armor Class 15 on an 8; Shield makes it 20.
    const warded = act(mage, hit('lira', 'm', 'greatsword'), d20s([10]));
    expect(spells(warded)).toEqual(['m shield']);
    expect(eventsOf(warded.events, 'attack')[0]).toMatchObject({ hit: false, armorClass: 20 });
    expect(of(warded.encounter, 'm').resources).toMatchObject({ 'spell:Protective Magic': 2 });
    expect(of(warded.encounter, 'm').reactionUsed).toBe(true);
    // A blow Shield could not turn is not worth the casting.
    expect(spells(act(mage, hit('lira', 'm', 'greatsword'), d20s([15], 2)))).toEqual([]);
  });

  it('gives up one attack of its Multiattack for a spell', () => {
    const dragon = structuredClone(versus('adult-red-dragon', [lira()]));
    dragon.combatants.m!.resources!['special:Fire Breath'] = 0;
    const step = act(dragon, { type: 'multiattack', actorId: 'm', targetId: 'lira' }, d20s([2, 2, 2, 2, 2]));
    expect(spells(step)).toEqual(['m scorching-ray']);
    expect(eventsOf(step.events, 'attack').map((event) => event.attack)).toEqual(['Scorching Ray', 'Scorching Ray', 'Scorching Ray', 'Rend', 'Rend']);
    expect(of(step.encounter, 'm').turn.actions).toBe(0);
  });

  it('holds one Concentration spell at a time, and loses it to a failed save', () => {
    const cultist = versus('cultist-fanatic', [lira(), korg()]);
    const held = act(cultist, cast('m', 'hold-person', { targets: ['korg'] }), d20s([2])).encounter;
    expect(conditions(held, 'korg')).toEqual(['paralyzed']);
    expect(of(held, 'm').concentration).toBe('hold-person');
    // While it holds the spell, the enemy turn does not trade it for Command.
    const next = autoTurn(turnOf(held, 'm'), d20s(Array.from({ length: 40 }, () => 2), 3));
    expect(spells(next).filter((line) => line.startsWith('m '))).toEqual([]);
    const struck = act(engaged(turnOf(held, 'lira'), 'lira', 'm'), hit('lira', 'm', 'greatsword'), d20s([15, 2], 3)).encounter;
    expect(of(struck, 'm').concentration).toBeUndefined();
    expect(conditions(struck, 'korg')).toEqual([]);
  });
});

describe('Legendary Actions', () => {
  const end = (enc: Encounter, id: string, faces: number[] = [], other = 3) => act(enc, { type: 'end_turn', actorId: id }, d20s(faces, other));
  const left = (enc: Encounter): number => of(enc, 'm').resources!['legendary-actions']!;
  /** The same fight with the turns in this order, the first creature about to act. */
  const inOrder = (enc: Encounter, ...order: string[]): Encounter => ({ ...structuredClone(enc), order, turnIndex: 0 });

  it('takes one right after another creature\'s turn, and has them back at the start of its own', () => {
    // The heroes act first here; the unicorn stands a zone away, within half its Speed of them.
    const field = inOrder(arena([lira(), korg(), monster('unicorn', 'm', 'far')]), 'lira', 'korg', 'm');
    stand(field, 'm', 9, 6);
    expect(left(field)).toBe(3);
    const first = end(field, 'lira', [15]);
    // Charging Horn: up to the weakest enemy, and one Radiant Horn attack.
    expect(used(first)).toEqual(['Charging Horn']);
    expect(of(first.encounter, 'm').zone).toBe('near');
    expect(eventsOf(first.events, 'attack').map((event) => [event.attackerId, event.attack])).toEqual([['m', 'Radiant Horn']]);
    expect(left(first.encounter)).toBe(2);
    expect(currentId(first.encounter)).toBe('korg');
    const second = end(first.encounter, 'korg', [15]);
    expect(used(second)).toEqual(['Charging Horn']);
    expect(left(second.encounter)).toBe(3);
    // Its own turn has begun: the count is whole again, and its own turn's end gives it none.
    expect(currentId(second.encounter)).toBe('m');
    expect(used(end(second.encounter, 'm'))).toEqual([]);
  });

  it('prefers what it can do once between its turns, then falls back on an attack', () => {
    const heroes = [lira(), korg(), pc(hero('maren', 5)), pc(hero('doran', 5))];
    const lair = inOrder(engaged(arena([...heroes, monster('adult-black-dragon', 'm', 'near')]), 'm', 'lira'), 'lira', 'korg', 'maren', 'doran', 'm');
    const cloud = end(lair, 'lira', [2], 2);
    expect(used(cloud)).toEqual(['Cloud of Insects']);
    expect(saveOf(cloud)).toMatchObject({ ability: 'dex', dc: 17 });
    const fear = end(cloud.encounter, 'korg', Array.from({ length: 8 }, () => 18));
    expect(used(fear)).toEqual(['Frightful Presence']);
    expect(eventsOf(fear.events, 'spell').map((event) => [event.casterId, event.spell])).toEqual([['m', 'fear']]);
    const pounce = end(fear.encounter, 'maren', Array.from({ length: 8 }, () => 18));
    expect(used(pounce)).toEqual(['Pounce']);
    expect(eventsOf(pounce.events, 'attack').map((event) => event.attack)).toEqual(['Rend']);
    expect(left(pounce.encounter)).toBe(0);
    // Three are all it has until its turn comes round.
    expect(used(end(pounce.encounter, 'doran', [18, 18]))).toEqual([]);
  });

  it('takes none while it cannot act', () => {
    const field = structuredClone(engaged(arena([lira(), monster('unicorn', 'm', 'near')]), 'm', 'lira'));
    field.combatants.m!.conditions.push({ id: 'stunned', source: 'test' });
    const step = end(field, 'lira');
    expect(used(step)).toEqual([]);
  });
});

describe('the enemy turn', () => {
  const plenty = (face: number, other = 3) => d20s(Array.from({ length: 60 }, () => face), other);
  /** Ends turns until it is the monster's again; `d6` is what its Recharge die shows. */
  const round = (enc: Encounter, d6: number): Encounter => {
    let next = enc;
    for (let guard = 0; guard < 8 && currentId(next) !== 'm'; guard += 1) next = act(next, { type: 'end_turn', actorId: currentId(next)! }, plenty(8, d6)).encounter;
    return next;
  };

  it('opens with a breath that is ready, and goes back to its attacks while it recharges', () => {
    const dragon = versus('young-white-dragon', [lira(), korg(), pc(hero('maren', 5))]);
    const first = autoTurn(dragon, plenty(8));
    expect(used({ encounter: first.encounter, events: first.events })).toEqual(['Cold Breath']);
    expect(eventsOf(first.events, 'save')).toHaveLength(3);
    expect(currentId(first.encounter)).not.toBe('m');
    const second = autoTurn(round(first.encounter, 1), plenty(8, 1));
    expect(eventsOf(second.events, 'feature')).toHaveLength(0);
    expect(eventsOf(second.events, 'attack')).toHaveLength(3);
  });

  it('walks up to use a breath that does not reach from where it stands', () => {
    const wolf = arena([monster('winter-wolf', 'm', 'far'), lira(), korg()]);
    const turn = autoTurn(wolf, plenty(8));
    expect(melee(turn.encounter, 'm')).toContain('lira');
    expect(eventsOf(turn.events, 'feature').map((event) => event.feature)).toEqual(['Cold Breath']);
  });

  it('opens with its strongest spell of the day, then the next, and keeps the rest for Shield', () => {
    const mage = versus('mage', [lira(), korg(), pc(hero('maren', 5))]);
    const first = autoTurn(mage, plenty(8));
    expect(eventsOf(first.events, 'spell').map((event) => [event.spell, event.targets.length])).toEqual([['cone-of-cold', 3]]);
    const second = autoTurn(round(first.encounter, 1), plenty(8));
    expect(eventsOf(second.events, 'spell').map((event) => event.spell)).toEqual(['fireball']);
  });

  it('keeps an at-will spell for when it catches several, and attacks a lone enemy', () => {
    // Its highest spell first: Power Word Kill, then Finger of Death, then Chain Lightning, each once a day.
    const together = autoTurn(arena([monster('lich', 'm', 'far'), lira(), korg()]), plenty(8));
    expect(eventsOf(together.events, 'spell').map((event) => event.spell)).toEqual(['power-word-kill']);
    const without = (...spells: string[]): Encounter => {
      const enc = structuredClone(arena([monster('lich', 'm', 'far'), lira(), ...(spells.includes('alone') ? [] : [korg()])]));
      for (const spell of ['power-word-kill', 'finger-of-death', 'chain-lightning']) if (spells.includes(spell)) enc.combatants.m!.resources![`spell:${spell}`] = 0;
      return enc;
    };
    expect(eventsOf(autoTurn(without('power-word-kill'), plenty(8)).events, 'spell').map((event) => event.spell)).toEqual(['finger-of-death']);
    expect(eventsOf(autoTurn(without('power-word-kill', 'finger-of-death'), plenty(8)).events, 'spell').map((event) => event.spell)).toEqual(['chain-lightning']);
    expect(eventsOf(autoTurn(without('power-word-kill', 'finger-of-death', 'chain-lightning'), plenty(8)).events, 'spell').map((event) => event.spell)).toEqual(['fireball']);
    const alone = without('power-word-kill', 'finger-of-death', 'chain-lightning', 'alone');
    const turn = autoTurn(alone, plenty(8));
    expect(eventsOf(turn.events, 'spell')).toHaveLength(0);
    expect(eventsOf(turn.events, 'attack').map((event) => event.attack)).toEqual(['Eldritch Burst', 'Eldritch Burst', 'Eldritch Burst']);
  });

  it('mends itself with a Bonus Action spell once it is Bloodied, and attacks all the same', () => {
    const priest = structuredClone(versus('priest', [lira()]));
    priest.combatants.m!.hp = 12;
    priest.combatants.m!.resources!['spell:spirit-guardians'] = 0;
    const turn = autoTurn(priest, plenty(8));
    expect(eventsOf(turn.events, 'spell').map((event) => event.spell)).toContain('healing-word');
    expect(eventsOf(turn.events, 'heal')[0]).toMatchObject({ targetId: 'm' });
    expect(eventsOf(turn.events, 'attack').length).toBeGreaterThan(0);
    // Unhurt, it raises its Spirit Guardians instead.
    const whole = autoTurn(versus('priest', [lira()]), plenty(8));
    expect(eventsOf(whole.events, 'spell').map((event) => event.spell)).toEqual(['spirit-guardians']);
  });

  it('does not waste an at-will action that is worth less than its attacks', () => {
    // A satyr's Mockery from afar, its hooves up close.
    const apart = autoTurn(arena([monster('satyr', 'm', 'far'), lira()]), plenty(8));
    expect(eventsOf(apart.events, 'feature').map((event) => event.feature)).toEqual(['Mockery']);
  });
});

describe('a monster in its lair', () => {
  it('has one more Legendary Resistance and one more Legendary Action, and is worth more', () => {
    const dragon = content.monster('adult-black-dragon')!;
    const abroad = monsterCombatant(dragon, { id: 'd', zone: 'far' });
    const home = monsterCombatant(dragon, { id: 'd', zone: 'far', lair: true });
    expect([abroad.resources!['legendary-resistance'], abroad.legendary!.uses, abroad.xp]).toEqual([3, 3, 11500]);
    expect([home.resources!['legendary-resistance'], home.legendary!.uses, home.xp]).toEqual([4, 4, 13000]);
    // A monster without a lair is the same anywhere.
    expect(monsterCombatant(content.monster('ogre')!, { id: 'o', zone: 'far', lair: true })).toEqual(monsterCombatant(content.monster('ogre')!, { id: 'o', zone: 'far' }));
  });

  it('is there at the word of the Game Master', async () => {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true, language: 'en' });
    const start = buildGmTools(game).find((entry) => entry.name === 'start_combat')!;
    const begun = await start.handler({ monsters: [{ monster: 'adult-black-dragon' }], lair: true, deadly: true } as never, {} as never);
    expect((begun.content[0] as { text: string }).text).toContain('worth 13000 XP');
    expect(game.rateFight([{ monster: 'adult-black-dragon' }]).xp).toBe(11500);
  });

  it("is there by itself where the scenario's map says the place is its lair", () => {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(3), store: new GameStore(save), seedParty: true, language: 'en' });
    game.startScenario('nameless-deep');
    game.startScenarioEncounter('derinin-teklifi');
    const aboleth = Object.values((game as unknown as { encounter: Encounter }).encounter.combatants).find((c) => c.ref === 'aboleth')!;
    expect([aboleth.legendary!.uses, aboleth.xp]).toEqual([4, 7200]);
  });
});
