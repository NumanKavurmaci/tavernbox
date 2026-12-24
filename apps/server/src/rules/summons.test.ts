import {
  SPELLS,
  autoTurn,
  breakConcentration,
  controllerOf,
  currentId,
  followersOf,
  join,
  seededRng,
  spirit,
  spiritForms,
  turnOptions,
  type CombatEvent,
  type Combatant,
  type Ctx,
  type Encounter,
  type Joining,
  type Summoner,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { describeCombatEvents } from '../describe.ts';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { field, on, passTo, who } from './board-helpers.ts';
import { act, cast, code, content, d20s, eventsOf, foe, hero, hit, knowing, monster, noDice, pc, type Step } from './helpers.ts';

/** The same fight after something the rules do outside a command. */
function after(enc: Encounter, run: (ctx: Ctx) => void): Step {
  const encounter = structuredClone(enc);
  const events: CombatEvent[] = [];
  run({ enc: encounter, rng: noDice, events });
  return { encounter, events };
}

/** The fight with a wolf this master has called, as a spell would call it. */
const called = (enc: Encounter, masterId: string, id = 'w1', joining: Joining = {}): Step =>
  after(enc, (ctx) => void join(ctx, monster('wolf', id, 'near'), ctx.enc.combatants[masterId]!, joining));

const types = (events: readonly CombatEvent[]): string[] => events.map((event) => event.type);
const goblin = (id: string, x: number, y: number): Combatant => on(monster('goblin-warrior', id, 'far'), x, y);

/** Tavi acts first, then Aldric and a goblin across the field. */
const skirmish = (): Encounter => field([on(pc(hero('tavi', 5)), 2, 6), on(pc(hero('aldric', 5)), 3, 9), goblin('g1', 10, 6)]);

describe('a creature called into a fight', () => {
  it('stands by its master, on its side, and plays right after it with its Initiative', () => {
    const { encounter, events } = called(skirmish(), 'tavi');
    const wolf = who(encounter, 'w1');
    expect(wolf).toMatchObject({ side: 'party', masterId: 'tavi', xp: 0 });
    expect(Math.max(Math.abs(wolf.at!.x - 2), Math.abs(wolf.at!.y - 6))).toBe(1);
    expect(encounter.order.slice(0, 2)).toEqual(['tavi', 'w1']);
    expect(encounter.initiative.w1).toBe(encounter.initiative.tavi);
    expect(events).toEqual([{ type: 'summon', combatantId: 'tavi', creatureId: 'w1' }]);
    expect(currentId(encounter)).toBe('tavi');
    expect(currentId(act(encounter, { type: 'end_turn', actorId: 'tavi' }).encounter)).toBe('w1');
  });

  it('appears nearest to the square it was called to', () => {
    const wolf = who(called(skirmish(), 'tavi', 'w1', { near: { x: 9, y: 6 } }).encounter, 'w1');
    expect(wolf.at).toEqual({ x: 9, y: 6 });
  });

  it('leaves the turn where it was when its master has already played, and lines up behind those called before it', () => {
    const later = passTo(skirmish(), 'g1').encounter;
    const one = called(later, 'tavi').encounter;
    expect(currentId(one)).toBe('g1');
    const two = called(one, 'tavi', 'w2').encounter;
    expect(two.order.slice(0, 3)).toEqual(['tavi', 'w1', 'w2']);
    expect(currentId(two)).toBe('g1');
    expect(followersOf(two, who(two, 'tavi')).map((c) => c.id)).toEqual(['w1', 'w2']);
  });

  it('refuses a second creature under the same id', () => {
    const one = called(skirmish(), 'tavi').encounter;
    expect(() => called(one, 'aldric')).toThrow('already');
  });

  it('answers to the character at the top of the chain of masters', () => {
    const one = called(skirmish(), 'tavi').encounter;
    const two = called(one, 'w1', 'w2').encounter;
    expect(controllerOf(two, who(two, 'w2')).id).toBe('tavi');
    expect(controllerOf(two, who(two, 'aldric')).id).toBe('aldric');
    expect(who(two, 'w2').side).toBe('party');
  });

  it('is offered to its enemies as a target and is caught in an area like anyone', () => {
    // The goblin has called the wolf: it stands beside the goblin, against the party.
    const enc = called(skirmish(), 'g1').encounter;
    expect(who(enc, 'w1').side).toBe('enemy');
    expect(turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'fire-bolt')!.targets).toContain('w1');
    const blast = act(enc, cast('tavi', 'fireball', { slotLevel: 3, at: { x: 10, y: 6 } }), d20s([5, 5], 3));
    expect(eventsOf(blast.events, 'save').map((event) => event.combatantId).sort()).toEqual(['g1', 'w1']);
  });
});

describe('a called creature leaving the fight', () => {
  /** Tavi holds the wolf with Concentration. */
  const held = (): Encounter => {
    const enc = called(skirmish(), 'tavi', 'w1', { held: { concentrationOf: 'tavi' } }).encounter;
    who(enc, 'tavi').concentration = 'summon-beast';
    return enc;
  };

  it('vanishes when the Concentration that holds it ends', () => {
    const ended = after(held(), (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!));
    expect(types(ended.events)).toEqual(['concentration', 'vanish']);
    expect(who(ended.encounter, 'w1')).toMatchObject({ gone: true, dead: true, hp: 0 });
    expect(followersOf(ended.encounter, who(ended.encounter, 'tavi'))).toEqual([]);
    // Its turn is passed over, and the fight goes on without it.
    expect(currentId(act(ended.encounter, { type: 'end_turn', actorId: 'tavi' }).encounter)).not.toBe('w1');
  });

  it('stays when Concentration on something else ends, and when nothing holds it', () => {
    const free = called(skirmish(), 'tavi').encounter;
    who(free, 'tavi').concentration = 'web';
    const ended = after(free, (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!));
    expect(who(ended.encounter, 'w1').gone).toBeUndefined();
    const other = held();
    who(other, 'aldric').concentration = 'bless';
    expect(who(after(other, (ctx) => breakConcentration(ctx, ctx.enc.combatants.aldric!)).encounter, 'w1').gone).toBeUndefined();
  });

  it('is gone for good at 0 Hit Points: it dies as any creature does, and nothing brings it back', () => {
    const enc = called(skirmish(), 'g1', 'w1', { near: { x: 3, y: 8 }, held: { concentrationOf: 'g1' } }).encounter;
    who(enc, 'w1').hp = 1;
    const struck = act(passTo(enc, 'aldric').encounter, hit('aldric', 'w1', 'longsword'), d20s([18], 4));
    expect(types(struck.events)).toContain('death');
    expect(types(struck.events)).not.toContain('vanish');
    expect(who(struck.encounter, 'w1')).toMatchObject({ gone: true, dead: true });
    expect(struck.encounter.over).toBeUndefined();
    const maren = field([on(pc(hero('maren', 5)), 2, 6), goblin('g1', 10, 6)]);
    const fallen = after(called(maren, 'maren').encounter, (ctx) => {
      ctx.enc.combatants.w1!.hp = 0;
      ctx.enc.combatants.w1!.dead = true;
      ctx.enc.combatants.w1!.gone = true;
    }).encounter;
    expect(code(() => act(fallen, cast('maren', 'revivify', { targets: ['w1'] })))).toBe('invalid-target');
    expect(turnOptions(fallen, 'maren').spells.find((spell) => spell.spell === 'revivify')?.targets ?? []).not.toContain('w1');
  });

  it('takes what it was concentrating on with it', () => {
    const enc = held();
    who(enc, 'w1').concentration = 'bless';
    const ended = after(enc, (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!));
    expect(eventsOf(ended.events, 'concentration').map((event) => event.combatantId)).toEqual(['tavi', 'w1']);
  });
});

describe('what the table is shown of a called creature', () => {
  it('names its master while it is there and drops it from the lists once it is gone', () => {
    const enc = called(skirmish(), 'tavi', 'w1', { held: { concentrationOf: 'tavi' } }).encounter;
    const shown = combatView(enc);
    expect(shown.order.slice(0, 2)).toEqual(['tavi', 'w1']);
    expect(shown.combatants.find((c) => c.id === 'w1')).toMatchObject({ masterId: 'tavi', side: 'party' });
    expect(shown.combatants.find((c) => c.id === 'tavi')).not.toHaveProperty('masterId');
    who(enc, 'tavi').concentration = 'summon-beast';
    const gone = combatView(after(enc, (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!)).encounter);
    expect(gone.order).not.toContain('w1');
    expect(gone.combatants.map((c) => c.id)).not.toContain('w1');
  });

  it('writes its coming and its going in the log, in both languages', () => {
    const enc = called(skirmish(), 'tavi').encounter;
    const events: CombatEvent[] = [
      { type: 'summon', combatantId: 'tavi', creatureId: 'w1' },
      { type: 'vanish', combatantId: 'w1' },
    ];
    expect(describeCombatEvents(events, enc, 'tr')).toEqual(['Tavi yanına Wolf çağırdı.', 'Wolf kayboldu.']);
    expect(describeCombatEvents(events, enc, 'en')).toEqual(['Tavi calls Wolf into the fight.', 'Wolf vanishes.']);
  });
});

describe('a called creature at the table', () => {
  function table() {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(4), store: new GameStore(save), seedParty: true });
    game.startCombat({ monsters: [{ monster: 'goblin-warrior', count: 2 }] });
    const inner = game as unknown as { encounter: Encounter };
    return { game, inner };
  }

  it('plays its own turn after its master and goes for the enemies of its side', () => {
    const { game, inner } = table();
    const master = game.combatView()!.currentId;
    expect(who(inner.encounter, master).side).toBe('party');
    inner.encounter = called(inner.encounter, master).encounter;
    const report = game.command({ type: 'end_turn', actorId: master });
    // The wolf has run at a goblin: it is no longer beside its master, and the turn has passed on from it.
    expect(report.lines.some((line) => line.startsWith('Wolf'))).toBe(true);
    expect(report.lines.join('\n')).not.toMatch(/Wolf, (Lira|Doran|Maren|Tavi)/);
    expect(game.combatView()!.currentId).not.toBe('w1');
  });

  it('is spoken for by whoever plays its master', () => {
    const { game, inner } = table();
    const master = game.combatView()!.currentId;
    inner.encounter = called(inner.encounter, master).encounter;
    expect(game.speakerFor('w1')).toBe(master);
    expect(game.speakerFor(master)).toBe(master);
    expect(game.speakerFor('nobody')).toBe('nobody');
  });
});

describe('the Summon spells', () => {
  /** Yaren acts first, with a goblin 40 feet east of her and Aldric to the south. */
  const grove = (level = 5, ...spells: string[]): Encounter =>
    field([on(pc(knowing(hero('yaren', level), 'summon-beast', ...spells)), 2, 6), on(pc(hero('aldric', level)), 3, 9), goblin('g1', 10, 6)]);
  const spirit = (enc: Encounter, master = 'yaren'): Combatant => followersOf(enc, who(enc, master))[0]!;
  /** The fight after its caster has called a creature, with the turn passed on to it. */
  const calledBy = (enc: Encounter, actor: string, spell: string, extra: Parameters<typeof cast>[2] = {}): Encounter =>
    act(act(enc, cast(actor, spell, extra)).encounter, { type: 'end_turn', actorId: actor }).encounter;

  it('calls a Bestial Spirit whose Armor Class and Hit Points grow with the slot', () => {
    const second = act(grove(), cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'land' }));
    expect(spirit(second.encounter)).toMatchObject({ name: 'Bestial Spirit', ac: 13, hp: 30, hpMax: 30, side: 'party', masterId: 'yaren', creatureType: 'beast', xp: 0 });
    expect(spirit(second.encounter).summoned).toEqual({ origin: { spell: 'summon-beast', level: 2 }, concentrationOf: 'yaren' });
    expect(who(second.encounter, 'yaren').concentration).toBe('summon-beast');
    expect(eventsOf(second.events, 'summon')).toEqual([{ type: 'summon', combatantId: 'yaren', creatureId: 'yaren-bestial-spirit' }]);
    const third = spirit(act(grove(), cast('yaren', 'summon-beast', { slotLevel: 3, choice: 'air' })).encounter);
    expect(third).toMatchObject({ ac: 14, hp: 25, speed: 60, flies: true });
    expect(third.passives).toEqual({ flyby: true });
    expect(third.multiattack).toBeUndefined();
    expect(spirit(act(grove(7), cast('yaren', 'summon-beast', { slotLevel: 4, choice: 'water' })).encounter)).toMatchObject({ ac: 15, hp: 40, multiattack: [{ options: ['Rend'], count: 2 }] });
  });

  it('offers the forms of the spell and the reach of the calling, and takes the first form when none is named', () => {
    const enc = grove();
    const option = turnOptions(enc, 'yaren').spells.find((spell) => spell.spell === 'summon-beast')!;
    expect(option).toMatchObject({ choices: ['air', 'land', 'water'], calls: { feet: 90, sight: true }, narrative: false, concentration: true });
    expect(spirit(act(enc, cast('yaren', 'summon-beast', { slotLevel: 2 })).encounter).flies).toBe(true);
  });

  it('sets the creature down by the square the command names, within 90 feet', () => {
    const enc = grove();
    expect(spirit(act(enc, cast('yaren', 'summon-beast', { slotLevel: 2, at: { x: 9, y: 6 } })).encounter).at).toEqual({ x: 9, y: 6 });
    // The space has to be free: not the goblin's own square.
    expect(code(() => act(enc, cast('yaren', 'summon-beast', { slotLevel: 2, at: { x: 10, y: 6 } })))).toBe('out-of-range');
    // Without a square it stands by its caster.
    const beside = spirit(act(enc, cast('yaren', 'summon-beast', { slotLevel: 2 })).encounter).at!;
    expect(Math.max(Math.abs(beside.x - 2), Math.abs(beside.y - 6))).toBe(1);
  });

  it('strikes with its caster\'s spell attack bonus right after its caster, at whoever is its caster\'s enemy', () => {
    const enc = calledBy(grove(), 'yaren', 'summon-beast', { slotLevel: 2, choice: 'land', at: { x: 9, y: 6 } });
    expect(currentId(enc)).toBe('yaren-bestial-spirit');
    const played = autoTurn(enc, d20s([15, 15], 1));
    const attack = eventsOf(played.events, 'attack')[0]!;
    const bonus = who(enc, 'yaren').sheet!.spellcasting!.attackBonus;
    expect(attack).toMatchObject({ attackerId: 'yaren-bestial-spirit', targetId: 'g1', attack: 'Rend', kind: 'melee', hit: true });
    expect(attack.roll!.total).toBe(15 + bonus);
    // 1d8 + 4 + the spell's level.
    expect(eventsOf(played.events, 'damage')[0]!.parts[0]).toMatchObject({ dice: '1d8+6', type: 'piercing', total: 7 });
    expect(currentId(played.encounter)).not.toBe('yaren-bestial-spirit');
  });

  it('is gone when its caster\'s Concentration ends, and the spell ends when the creature dies', () => {
    const enc = act(grove(), cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'land' })).encounter;
    const lost = after(enc, (ctx) => breakConcentration(ctx, ctx.enc.combatants.yaren!));
    expect(types(lost.events)).toEqual(['concentration', 'vanish']);
    expect(spirit(lost.encounter)).toBeUndefined();
    const hurt = structuredClone(enc);
    spirit(hurt).hp = 1;
    spirit(hurt).side = 'enemy';
    const slain = act(passTo(hurt, 'aldric').encounter, hit('aldric', 'yaren-bestial-spirit', 'longsword'), d20s([18], 4));
    expect(types(slain.events).filter((type) => type === 'death' || type === 'vanish' || type === 'concentration')).toEqual(['death', 'concentration']);
    expect(who(slain.encounter, 'yaren').concentration).toBeUndefined();
  });

  it('gives way to the next creature the same caster calls', () => {
    const first = act(grove(), cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'land' })).encounter;
    const again = act(passTo(first, 'yaren').encounter, cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'air' }));
    expect(eventsOf(again.events, 'vanish')).toEqual([{ type: 'vanish', combatantId: 'yaren-bestial-spirit' }]);
    expect(followersOf(again.encounter, who(again.encounter, 'yaren')).map((c) => c.id)).toEqual(['yaren-bestial-spirit-2']);
    expect(again.encounter.order.filter((id) => id.startsWith('yaren'))).toEqual(['yaren', 'yaren-bestial-spirit', 'yaren-bestial-spirit-2']);
  });

  it('ends for Dispel Magic cast on the creature', () => {
    const tavi = on(foe(knowing(hero('tavi', 5), 'dispel-magic')), 10, 8);
    const enc = act(field([on(pc(knowing(hero('yaren', 5), 'summon-beast')), 2, 6), tavi]), cast('yaren', 'summon-beast', { slotLevel: 3, choice: 'land' })).encounter;
    expect(turnOptions(passTo(enc, 'tavi').encounter, 'tavi').spells.find((spell) => spell.spell === 'dispel-magic')!.targets).toContain('yaren-bestial-spirit');
    const dispelled = act(passTo(enc, 'tavi').encounter, cast('tavi', 'dispel-magic', { slotLevel: 3, targets: ['yaren-bestial-spirit'] }));
    expect(types(dispelled.events)).toEqual(expect.arrayContaining(['vanish', 'concentration']));
    expect(who(dispelled.encounter, 'yaren-bestial-spirit').gone).toBe(true);
    expect(who(dispelled.encounter, 'yaren').concentration).toBeUndefined();
  });

  it('shows the party the Hit Points of the creature it called', () => {
    const enc = act(grove(), cast('yaren', 'summon-beast', { slotLevel: 2, choice: 'land' })).encounter;
    expect(combatView(enc).combatants.find((c) => c.id === 'yaren-bestial-spirit')).toMatchObject({ hp: 30, hpMax: 30, masterId: 'yaren', ref: 'bestial-spirit', kind: 'monster' });
  });
});

describe('the creatures of the Summon spells', () => {
  const by: Summoner = { attack: 7, dc: 15, proficiency: 4 };

  it.each([
    ['summon-beast', 'air', 2, 13, 20],
    ['summon-beast', 'land', 2, 13, 30],
    ['summon-beast', 'water', 4, 15, 40],
    ['summon-fey', 'mirthful', 3, 15, 30],
    ['summon-fey', 'mirthful', 5, 17, 50],
    ['summon-undead', 'ghostly', 3, 14, 30],
    ['summon-undead', 'putrid', 4, 15, 40],
    ['summon-undead', 'skeletal', 3, 14, 20],
    ['summon-aberration', 'beholderkin', 4, 15, 40],
    ['summon-aberration', 'mind-flayer', 5, 16, 50],
    ['summon-aberration', 'slaad', 6, 17, 60],
    ['summon-construct', 'clay', 4, 17, 40],
    ['summon-construct', 'metal', 5, 18, 55],
    ['summon-construct', 'stone', 6, 19, 70],
    ['summon-elemental', 'air', 4, 15, 50],
    ['summon-elemental', 'earth', 5, 16, 60],
    ['summon-elemental', 'fire', 4, 15, 50],
    ['summon-elemental', 'water', 6, 17, 70],
    ['summon-celestial', 'avenger', 5, 16, 40],
    ['summon-celestial', 'defender', 5, 18, 40],
    ['summon-dragon', 'fire', 5, 19, 50],
    ['summon-dragon', 'acid', 6, 20, 60],
    ['summon-fiend', 'demon', 6, 18, 50],
    ['summon-fiend', 'devil', 6, 18, 40],
    ['summon-fiend', 'yugoloth', 6, 18, 60],
    ['giant-insect', 'centipede', 4, 15, 30],
    ['giant-insect', 'spider', 5, 16, 40],
    ['giant-insect', 'wasp', 6, 17, 50],
  ] as const)('%s (%s) with a level %i slot has Armor Class %i and %i Hit Points', (spell, form, level, armorClass, hitPoints) => {
    const def = spirit(spell, form, level, by)!;
    expect(def).toMatchObject({ armorClass, hitPoints, proficiencyBonus: 4, xp: 0 });
    for (const attack of def.attacks) expect(attack.attackBonus).toBe(7);
    for (const action of def.actions ?? []) expect(action.save?.dc).toBe(15);
    // Half the spell's level in attacks, rounded down.
    expect(def.multiattack?.[0]?.count ?? 1).toBe(Math.floor(level / 2));
  });

  it('names every form its spell offers, and nothing for another spell', () => {
    expect(spiritForms('summon-elemental')).toEqual(['air', 'earth', 'fire', 'water']);
    expect(spiritForms('summon-dragon')).toEqual(['acid', 'cold', 'fire', 'lightning', 'poison']);
    expect(spiritForms('fireball')).toBeUndefined();
    expect(spirit('summon-beast', 'fire', 2, by)).toBeUndefined();
    for (const spell of ['summon-beast', 'summon-fey', 'summon-undead', 'summon-aberration', 'summon-construct', 'summon-elemental', 'summon-celestial', 'summon-dragon', 'summon-fiend', 'giant-insect']) {
      expect(SPELLS[spell]!.choices ?? ['mirthful']).toEqual(spiritForms(spell));
      expect(content.spell(spell)).toBeDefined();
    }
  });

  it('deals what its stat block says, with the spell\'s level in the damage', () => {
    const damage = (spell: string, form: string, level: number) => spirit(spell, form, level, by)!.attacks.map((attack) => [attack.name, attack.kind, ...attack.damage.map((roll) => `${roll.dice} ${roll.type}`)]);
    expect(damage('summon-fey', 'mirthful', 3)).toEqual([['Fey Blade', 'melee', '2d6+6 force']]);
    expect(damage('summon-undead', 'skeletal', 4)).toEqual([['Grave Bolt', 'ranged', '2d4+7 necrotic']]);
    expect(damage('summon-elemental', 'air', 4)).toEqual([['Slam', 'melee', '1d10+8 lightning']]);
    expect(damage('summon-elemental', 'water', 5)).toEqual([['Slam', 'melee', '1d10+9 cold']]);
    expect(damage('summon-celestial', 'avenger', 5)).toEqual([['Radiant Bow', 'ranged', '2d6+7 radiant']]);
    expect(damage('summon-fiend', 'devil', 6)).toEqual([['Fiery Strike', 'melee', '2d6+9 fire']]);
    expect(damage('giant-insect', 'spider', 4)).toEqual([['Poison Jab', 'melee', '1d6+7 piercing', '1d4 poison'], ['Web Bolt', 'ranged', '1d10+7 bludgeoning']]);
    expect(spirit('summon-fiend', 'devil', 6, by)!.attacks[0]).toMatchObject({ reach: 5, range: { normal: 150, long: 150 } });
    expect(spirit('summon-dragon', 'cold', 5, by)!.attacks[0]).toMatchObject({ name: 'Rend', reach: 10, damage: [{ dice: '1d6+9', type: 'piercing' }] });
  });

  /** An enemy Wizard of level 11 at the east end who knows the spell, Aldric two squares west of where its creature is called, and an ogre of the party's making far to the north. */
  const against = (spell: string): Encounter => field([on(foe(knowing(hero('tavi', 11), spell)), 12, 6), on(pc(hero('aldric', 11)), 6, 6)]);
  const summoned = (spell: string, choice: string, slotLevel: number): Encounter => act(against(spell), cast('tavi', spell, { slotLevel, choice, at: { x: 8, y: 6 } })).encounter;
  const its = (enc: Encounter): Combatant => followersOf(enc, who(enc, 'tavi'))[0]!;

  it('burns whoever strikes a Metal construct in melee', () => {
    const enc = passTo(summoned('summon-construct', 'metal', 4), 'aldric', 2).encounter;
    const struck = act(enc, hit('aldric', its(enc).id, 'longsword'), d20s([19], 6));
    expect(eventsOf(struck.events, 'damage').find((event) => event.targetId === 'aldric')).toMatchObject({ source: 'Heated Body', parts: [{ dice: '1d10', type: 'fire', total: 6 }] });
  });

  it('keeps whoever stays beside a Stone construct sluggish, turn after turn', () => {
    const first = passTo(summoned('summon-construct', 'stone', 6), 'aldric', 2);
    expect(eventsOf(first.events, 'feature').map((event) => event.feature)).toContain('Stony Lethargy');
    expect(who(first.encounter, 'aldric').effects.map((state) => state.id)).toEqual(expect.arrayContaining(['slowed', 'no-reactions']));
    // The handicap runs out as the construct's next turn ends, and that is when it is laid again.
    const second = passTo(first.encounter, 'aldric', 2);
    expect(eventsOf(second.events, 'save').filter((event) => event.source === 'Stony Lethargy')).toHaveLength(1);
    expect(who(second.encounter, 'aldric').effects.filter((state) => state.id === 'slowed')).toHaveLength(1);
  });

  it('has a Demon burst as it dies', () => {
    const enc = passTo(summoned('summon-fiend', 'demon', 6), 'aldric', 2).encounter;
    its(enc).hp = 1;
    const slain = act(enc, hit('aldric', its(enc).id, 'longsword'), d20s([19, 3], 5));
    expect(eventsOf(slain.events, 'feature').map((event) => event.feature)).toContain('Death Throes');
    const save = eventsOf(slain.events, 'save').find((event) => event.combatantId === 'aldric')!;
    expect(save).toMatchObject({ ability: 'dex', dc: who(enc, 'tavi').sheet!.spellcasting!.saveDc });
    // 2d10 + the spell's level.
    expect(eventsOf(slain.events, 'damage').find((event) => event.targetId === 'aldric')!.parts[0]).toMatchObject({ dice: '2d10+6', type: 'fire' });
    expect(who(slain.encounter, 'tavi').concentration).toBeUndefined();
  });

  it('poisons those around a Putrid spirit, and its claw paralyzes the poisoned', () => {
    const enc = act(summoned('summon-undead', 'putrid', 3), { type: 'end_turn', actorId: 'tavi' }).encounter;
    // It walks up and claws; at the end of its turn the aura takes hold of Aldric, who fails the save.
    const first = autoTurn(enc, d20s([15, 2], 3));
    expect(who(first.encounter, 'aldric').conditions.map((s) => s.id)).toEqual(['poisoned']);
    expect(eventsOf(first.events, 'feature').map((event) => event.feature)).toContain('Festering Aura');
    const round = passTo(first.encounter, its(enc).id, 2).encounter;
    expect(who(round, 'aldric').conditions.map((s) => s.id)).toContain('poisoned');
    const second = autoTurn(round, d20s([15, 2], 3));
    expect(eventsOf(second.events, 'condition').find((event) => event.condition === 'paralyzed')).toMatchObject({ targetId: 'aldric', added: true, source: 'Rotting Claw' });
  });

  it('holds whoever a spider\'s Web Bolt hits where they stand', () => {
    const yaren = field([on(pc(knowing(hero('yaren', 7), 'giant-insect')), 2, 6), goblin('g1', 11, 6), on(monster('ogre', 'o1', 'far'), 12, 2)]);
    const enc = act(act(yaren, cast('yaren', 'giant-insect', { slotLevel: 4, choice: 'spider' })).encounter, { type: 'end_turn', actorId: 'yaren' }).encounter;
    const webbed = act(enc, hit('yaren-giant-insect', 'o1', 'Web Bolt'), d20s([15], 1));
    expect(eventsOf(webbed.events, 'attack')[0]).toMatchObject({ attack: 'Web Bolt', kind: 'ranged', hit: true });
    expect(who(webbed.encounter, 'o1').effects.map((e) => e.id)).toContain('halted');
    // Until the start of the insect's next turn.
    expect(who(passTo(webbed.encounter, 'yaren-giant-insect', 2).encounter, 'o1').effects.map((e) => e.id)).not.toContain('halted');
  });

  it('gives the caster of a Draconic Spirit the resistance of its breath, and the spirit breathes along with its attacks', () => {
    const enc = summoned('summon-dragon', 'cold', 5);
    expect(who(enc, 'tavi').effects.find((e) => e.id === 'energy-protection')).toMatchObject({ damageType: 'cold', concentrationOf: 'tavi' });
    const played = autoTurn(act(enc, { type: 'end_turn', actorId: 'tavi' }).encounter, d20s([15, 15, 2], 3));
    expect(eventsOf(played.events, 'attack').map((event) => event.attack)).toEqual(['Rend', 'Rend']);
    expect(eventsOf(played.events, 'feature').map((event) => event.feature)).toEqual(['Breath Weapon']);
    expect(eventsOf(played.events, 'damage').at(-1)!.parts[0]).toMatchObject({ dice: '2d6', type: 'cold' });
    const ended = after(enc, (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!)).encounter;
    expect(who(ended, 'tavi').effects.find((e) => e.id === 'energy-protection')).toBeUndefined();
  });

  it('has a Mirthful fey charm someone near it at the end of its turn, until that one is hurt', () => {
    // Doran, not Aldric: a Paladin's aura keeps Charmed away.
    const meadow = field([on(foe(knowing(hero('tavi', 11), 'summon-fey')), 12, 6), on(pc(hero('doran', 11)), 6, 6)]);
    const enc = act(act(meadow, cast('tavi', 'summon-fey', { slotLevel: 3, at: { x: 8, y: 6 } })).encounter, { type: 'end_turn', actorId: 'tavi' }).encounter;
    const played = autoTurn(enc, d20s([2, 2], 3));
    expect(eventsOf(played.events, 'feature').map((event) => event.feature)).toEqual(['Fey Step']);
    expect(who(played.encounter, 'doran').conditions).toMatchObject([{ id: 'charmed', sourceId: its(enc).id, endsOnDamage: true }]);
  });

  it('keeps a Slaad\'s wounds closing and those of whom it claws open', () => {
    const enc = act(summoned('summon-aberration', 'slaad', 4), { type: 'end_turn', actorId: 'tavi' }).encounter;
    const played = autoTurn(enc, d20s([15, 15], 3));
    expect(who(played.encounter, 'aldric').effects.map((e) => e.id)).toContain('no-healing');
    const hurt = structuredClone(played.encounter);
    its(hurt).hp -= 20;
    const next = passTo(hurt, its(hurt).id, 2);
    expect(eventsOf(next.events, 'heal').find((event) => event.targetId === its(hurt).id)).toMatchObject({ amount: 5 });
  });
});

describe('what else a spell calls, sets down or sends away', () => {
  /** Tavi acts first; a skeleton stands next to Maren, and a goblin far to the east. */
  const yard = (level = 9): Encounter =>
    field([
      on(pc(knowing(hero('tavi', level), 'animate-objects', 'faithful-hound')), 2, 6),
      on(pc(knowing(hero('maren', level), 'dispel-evil-and-good')), 4, 9),
      on(monster('skeleton', 's1', 'near'), 5, 9),
      goblin('g1', 12, 6),
    ]);
  const objects = (enc: Encounter): Combatant[] => followersOf(enc, who(enc, 'tavi'));
  const offered = (enc: Encounter, actor: string, spell: string) => turnOptions(enc, actor).spells.find((option) => option.spell === spell);
  const hound = (enc: Encounter) => who(enc, 'tavi').effects.find((state) => state.id === 'faithful-hound');

  it('animates an object for each point of its caster\'s spellcasting modifier, all of them held by one Concentration', () => {
    const made = act(yard(), cast('tavi', 'animate-objects', { slotLevel: 5 }));
    expect(objects(made.encounter).map((object) => object.name)).toEqual([1, 2, 3, 4, 5].map((n) => `Animated Object ${n}`));
    expect(objects(made.encounter)[0]).toMatchObject({ ac: 15, hp: 10, creatureType: 'construct', masterId: 'tavi', xp: 0 });
    expect(objects(made.encounter)[0]!.attacks).toMatchObject([{ name: 'Slam', attackBonus: 9, damage: [{ dice: '1d4+3', type: 'force' }] }]);
    expect(made.encounter.order.slice(0, 6)).toEqual(['tavi', ...objects(made.encounter).map((object) => object.id)]);
    expect(offered(yard(), 'tavi', 'animate-objects')).toMatchObject({ calls: { feet: 120, sight: true }, concentration: true });
    // A higher slot makes them hit harder.
    expect(objects(act(yard(11), cast('tavi', 'animate-objects', { slotLevel: 6 })).encounter)[0]!.attacks![0]!.damage[0]!.dice).toBe('2d4+3');
    const over = after(made.encounter, (ctx) => breakConcentration(ctx, ctx.enc.combatants.tavi!));
    expect(objects(over.encounter)).toEqual([]);
    expect(eventsOf(over.events, 'vanish')).toHaveLength(5);
  });

  it('keeps to the number of creatures the table lets one character keep', () => {
    const limited: Encounter = { ...yard(11), controlLimit: 2 };
    const two = act(limited, cast('tavi', 'animate-objects', { slotLevel: 5 })).encounter;
    expect(objects(two)).toHaveLength(2);
    // Casting the spell anew lets its creatures go, so it stays on offer.
    expect(offered(passTo(two, 'tavi').encounter, 'tavi', 'animate-objects')).toBeDefined();
    // With two creatures that no Concentration of its own holds, the caster calls nothing more: a watchdog is not a creature.
    const wolves = called(called(limited, 'tavi', 'w1').encounter, 'tavi', 'w2').encounter;
    expect(offered(wolves, 'tavi', 'animate-objects')).toBeUndefined();
    expect(offered(wolves, 'tavi', 'faithful-hound')).toBeDefined();
    expect(code(() => act(wolves, cast('tavi', 'animate-objects', { slotLevel: 5 })))).toBe('too-many');
    // A table without the rule counts nobody.
    const free = called(called(yard(), 'tavi', 'w1').encounter, 'tavi', 'w2').encounter;
    expect(objects(act(free, cast('tavi', 'animate-objects', { slotLevel: 5 })).encounter)).toHaveLength(7);
  });

  it('sets a watchdog down that bites an enemy next to it at the start of each of its caster\'s turns', () => {
    const enc = yard();
    expect(offered(enc, 'tavi', 'faithful-hound')).toMatchObject({ calls: { feet: 30, sight: true }, concentration: false });
    const set = act(enc, cast('tavi', 'faithful-hound', { slotLevel: 4, at: { x: 5, y: 8 } }));
    expect(hound(set.encounter)).toMatchObject({ at: { x: 5, y: 8 }, dc: 17 });
    expect(who(set.encounter, 'tavi').concentration).toBeUndefined();
    expect(combatView(set.encounter).areas).toMatchObject([{ source: 'faithful-hound', name: 'Faithful Hound', cells: [{ x: 5, y: 8 }], damageType: 'force' }]);
    // The skeleton fails its Dexterity save: 4d8 Force damage, every die a 2.
    const bitten = passTo(set.encounter, 'tavi', 3, 2);
    expect(eventsOf(bitten.events, 'save').at(-1)).toMatchObject({ combatantId: 's1', ability: 'dex', dc: 17, success: false, source: 'faithful-hound' });
    expect(who(bitten.encounter, 's1').hp).toBe(who(enc, 's1').hp - 8);
    // One that makes the save takes nothing, and the goblin is too far away to be bitten at all.
    const spared = passTo(set.encounter, 'tavi', 18, 2);
    expect(eventsOf(spared.events, 'save').map((event) => event.combatantId)).toEqual(['s1']);
    expect(who(spared.encounter, 's1').hp).toBe(who(enc, 's1').hp);
  });

  it('takes the free square nearest to its caster when none is named, and no square out of reach', () => {
    const enc = yard();
    const beside = hound(act(enc, cast('tavi', 'faithful-hound', { slotLevel: 4 })).encounter)!.at!;
    expect(Math.max(Math.abs(beside.x - 2), Math.abs(beside.y - 6))).toBe(1);
    expect(code(() => act(enc, cast('tavi', 'faithful-hound', { slotLevel: 4, at: { x: 12, y: 12 } })))).toBe('out-of-range');
    // Nor the square somebody stands on.
    expect(code(() => act(enc, cast('tavi', 'faithful-hound', { slotLevel: 4, at: { x: 5, y: 9 } })))).toBe('out-of-range');
  });

  it('moves the watchdog up to 30 feet from where it stands with a later action, for no spell slot', () => {
    const set = act(yard(), cast('tavi', 'faithful-hound', { slotLevel: 4, at: { x: 5, y: 8 } })).encounter;
    // Not in the turn it was cast.
    expect(offered(set, 'tavi', 'faithful-hound')).toBeUndefined();
    const later = passTo(set, 'tavi').encounter;
    expect(offered(later, 'tavi', 'faithful-hound')).toMatchObject({ again: true, slotLevels: [], calls: { feet: 30, sight: true, from: { x: 5, y: 8 } } });
    // 30 feet from the hound, 45 from Tavi.
    const moved = act(later, cast('tavi', 'faithful-hound', { at: { x: 11, y: 6 } }));
    expect(hound(moved.encounter)!.at).toEqual({ x: 11, y: 6 });
    expect(who(moved.encounter, 'tavi').slots).toEqual(who(later, 'tavi').slots);
    expect(who(moved.encounter, 'tavi').turn.actions).toBe(0);
    expect(code(() => act(later, cast('tavi', 'faithful-hound', { at: { x: 12, y: 8 } })))).toBe('out-of-range');
  });

  /** Maren acts first, with Dispel Evil and Good already at work: a skeleton and a wolf next to her, Doran behind her. */
  const chapel = (): Encounter =>
    act(
      field([on(pc(knowing(hero('maren', 9), 'dispel-evil-and-good')), 4, 9), on(monster('skeleton', 's1', 'near'), 5, 9), on(monster('wolf', 'w1', 'near'), 4, 10), on(pc(hero('doran', 9)), 3, 9)]),
      cast('maren', 'dispel-evil-and-good', { slotLevel: 5 }),
    ).encounter;

  it('gives Celestials, Elementals, Fey, Fiends and Undead Disadvantage on attacks against the caster of Dispel Evil and Good', () => {
    const enc = chapel();
    expect(who(enc, 'maren')).toMatchObject({ concentration: 'dispel-evil-and-good', effects: [{ id: 'dispel-evil-and-good', concentrationOf: 'maren' }] });
    const skeleton = passTo(enc, 's1').encounter;
    const struck = act(skeleton, { type: 'attack', actorId: 's1', targetId: 'maren', weapon: 'Shortsword' }, d20s([15, 3], 1));
    expect(eventsOf(struck.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', disadvantage: ['Dispel Evil and Good'] });
    // Doran is no better off, and a wolf is none of those.
    const other = act(skeleton, { type: 'attack', actorId: 's1', targetId: 'doran', weapon: 'Shortsword' }, d20s([15, 15, 15], 1));
    expect(eventsOf(other.events, 'attack')[0]!.roll.disadvantage).toEqual([]);
    const bite = act(passTo(enc, 'w1').encounter, { type: 'attack', actorId: 'w1', targetId: 'maren', weapon: 'Bite' }, d20s([15, 15, 15, 15], 1));
    expect(eventsOf(bite.events, 'attack')[0]!.roll.disadvantage).toEqual([]);
  });

  it('sends such a creature away for good with a touch, which ends the spell whether or not the creature goes', () => {
    const later = passTo(chapel(), 'maren').encounter;
    expect(offered(later, 'maren', 'dispel-evil-and-good')).toMatchObject({ again: true, slotLevels: [], targets: ['s1'], target: { type: 'creatures', range: 'touch' } });
    const sent = act(later, cast('maren', 'dispel-evil-and-good', { targets: ['s1'] }), d20s([2], 1));
    expect(eventsOf(sent.events, 'save')[0]).toMatchObject({ combatantId: 's1', ability: 'cha', success: false });
    expect(eventsOf(sent.events, 'vanish')).toEqual([{ type: 'vanish', combatantId: 's1' }]);
    expect(who(sent.encounter, 's1')).toMatchObject({ gone: true, dead: true });
    expect(who(sent.encounter, 'maren').concentration).toBeUndefined();
    expect(combatView(sent.encounter).order).not.toContain('s1');
    const stays = act(later, cast('maren', 'dispel-evil-and-good', { targets: ['s1'] }), d20s([20], 1));
    expect(who(stays.encounter, 's1').gone).toBeUndefined();
    expect(who(stays.encounter, 'maren').effects).toEqual([]);
    // Nothing to do to a wolf, or to a friend nobody of that kind has a hold on.
    expect(code(() => act(later, cast('maren', 'dispel-evil-and-good', { targets: ['w1'] })))).toBe('invalid-target');
    expect(code(() => act(later, cast('maren', 'dispel-evil-and-good', { targets: ['doran'] })))).toBe('invalid-target');
  });

  it('wins the fight when the creature it sends away was the last enemy', () => {
    const alone = act(field([on(pc(knowing(hero('maren', 9), 'dispel-evil-and-good')), 4, 9), on(monster('skeleton', 's1', 'near'), 5, 9)]), cast('maren', 'dispel-evil-and-good', { slotLevel: 5 })).encounter;
    const sent = act(passTo(alone, 'maren').encounter, cast('maren', 'dispel-evil-and-good', { targets: ['s1'] }), d20s([2], 1));
    expect(sent.encounter.over).toMatchObject({ winner: 'party', xp: 50 });
  });

  it('frees a friend of what such a creature frightened or charmed it with, and of nothing else', () => {
    const scared = structuredClone(passTo(chapel(), 'maren').encounter);
    scared.combatants.doran!.conditions.push({ id: 'frightened', source: 'Dreadful Glare', sourceId: 's1' }, { id: 'frightened', source: 'Howl', sourceId: 'w1' });
    expect(offered(scared, 'maren', 'dispel-evil-and-good')!.targets).toEqual(['s1', 'doran']);
    const freed = act(scared, cast('maren', 'dispel-evil-and-good', { targets: ['doran'] }));
    expect(who(freed.encounter, 'doran').conditions).toEqual([{ id: 'frightened', source: 'Howl', sourceId: 'w1' }]);
    expect(who(freed.encounter, 'maren').concentration).toBeUndefined();
  });
});
