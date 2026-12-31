import { castingBlocked, characterCombatant, characterView, freeHands, handsView, turnOptions, withComponentUses, type Character, type Combatant, type Encounter } from '@dnd/rules-engine';
import { allSpells } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { refusal } from '../refusals.ts';
import { act, arena, cast, code, content, d20s, eventsOf, hero, hit, knowing, monster, stand, turnOf } from './helpers.ts';

/** The hands of the spell components rule: E1 to E18 of its plan. */

const RULE = { spellComponents: true };
const SURE = (): ReturnType<typeof d20s> => d20s(Array<number>(20).fill(15), 3);

/** The character at a table with the rule, with only these weapons and these things to cast with; `free` when the turn's object interaction is still there. */
interface Kit { weapons?: string[]; bag?: string[]; shield?: boolean; feat?: string; held?: string[]; handled?: boolean }
function armed(character: Character, { weapons = [], bag = [], shield = false, feat, held, handled }: Kit = {}): Combatant {
  const carrying: Character = {
    ...character,
    inventory: [...weapons, ...bag, ...(shield ? ['shield'] : [])].map((index) => ({ index, count: 1 })),
    equipped: { shield },
  };
  const c = characterCombatant(carrying, content, 'near', 'party', RULE);
  if (feat) (c.sheet!.feats as string[]).push(feat);
  if (held) c.kit!.held = held;
  if (handled) c.turn.handled = true;
  return c;
}
/** Its turn in a fight, with an ogre next to it. */
function fight(c: Combatant, handled = false): Encounter {
  const enc = arena([c, monster('ogre', 'ogre', 'near')]);
  const me = enc.combatants[c.id]!;
  const { x, y } = enc.combatants.ogre!.at!;
  stand(enc, c.id, x - 1, y);
  me.slots = me.slots?.map(() => 4);
  if (handled) me.turn.handled = true;
  return enc;
}
const held = (enc: Encounter, id: string): string[] => enc.combatants[id]!.kit!.held!;
const why = (enc: Encounter, id: string, spell: string): string | undefined => {
  const c = enc.combatants[id]!;
  const known = c.sheet!.spells.find((entry) => entry.index === spell)!;
  return castingBlocked(enc, c, known)?.code;
};
const cleric = hero('maren', 5);
const wizard = hero('tavi', 5);
const cure = cast('maren', 'cure-wounds', { slotLevel: 1, targets: ['maren'] });

describe('hands and gestures', () => {
  it('E1: a sword and a Shield leave no hand for a spell with gestures once the interaction is spent', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true }), true);
    expect(code(() => act(enc, cure, SURE()))).toBe('no-hand');
    expect(() => act(enc, cure, SURE())).toThrow('Cure Wounds needs a free hand, and both hands of Maren are taken');
    expect(turnOptions(enc, 'maren').spells.map((spell) => spell.spell)).not.toContain('cure-wounds');
    expect(turnOptions(enc, 'maren').withheld?.lacking).toContainEqual(expect.objectContaining({ spell: 'cure-wounds', code: 'no-hand' }));
  });
  it('E2: with the interaction left the weapon is put away by itself, and the spell is cast', () => {
    const after = act(fight(armed(cleric, { weapons: ['mace'], shield: true })), cure, SURE()).encounter;
    expect(held(after, 'maren')).toEqual([]);
    expect(after.combatants.maren!.turn.handled).toBe(true);
  });
  it('E3: War Caster makes the gestures with full hands', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true, feat: 'war-caster' }), true);
    expect(held(act(enc, cure, SURE()).encounter, 'maren')).toEqual(['mace']);
  });
  it('E4: War Caster does not hold the focus', () => {
    for (const feat of [undefined, 'war-caster']) {
      const enc = fight(armed(cleric, { weapons: ['mace'], bag: ['reliquary'], shield: true, ...(feat ? { feat } : {}) }), true);
      expect(why(enc, 'maren', 'bless'), feat).toBe('no-hand');
    }
    // Neither does it empty a hand for a pouch.
    expect(why(fight(armed(cleric, { weapons: ['mace'], bag: ['component-pouch'], shield: true, feat: 'war-caster' }), true), 'maren', 'hold-person')).toBe('no-hand');
  });
  it('E5: an emblem on the Shield serves the spell with a material, and not the one without', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], bag: ['emblem'], shield: true }), true);
    expect(why(enc, 'maren', 'bless')).toBeUndefined();
    expect(why(enc, 'maren', 'cure-wounds')).toBe('no-hand');
  });
  it('E6: a worn amulet fills no hand', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], bag: ['amulet'] }), true);
    const after = act(enc, cast('maren', 'bless', { slotLevel: 1, targets: ['maren'] }), SURE()).encounter;
    expect(held(after, 'maren')).toEqual(['mace']);
    // The gestures still take a hand, unless War Caster makes them.
    expect(why(fight(armed(cleric, { weapons: ['mace'], bag: ['amulet'], shield: true }), true), 'maren', 'bless')).toBe('no-hand');
    expect(why(fight(armed(cleric, { weapons: ['mace'], bag: ['amulet'], shield: true, feat: 'war-caster' }), true), 'maren', 'bless')).toBeUndefined();
  });
  it('E7: a Quarterstaff strikes and is the focus at once', () => {
    const c = armed(wizard, { weapons: ['quarterstaff', 'dagger'] });
    expect(c.kit!.held).toEqual(['quarterstaff']);
    const enc = fight(c, true);
    const after = act(enc, cast('tavi', 'fireball', { slotLevel: 3, targets: ['ogre'] }), SURE()).encounter;
    expect(held(after, 'tavi')).toEqual(['quarterstaff']);
    expect(() => act(enc, hit('tavi', 'ogre', 'quarterstaff', { twoHanded: true }), SURE())).not.toThrow();
  });
  it('E8: a Component Pouch needs a free hand', () => {
    const kit = { weapons: ['dagger', 'mace'], bag: ['component-pouch'] };
    expect(why(fight(armed(wizard, { ...kit, held: ['dagger', 'mace'] }), true), 'tavi', 'fireball')).toBe('no-hand');
    expect(why(fight(armed(wizard, { ...kit, held: ['dagger'] }), true), 'tavi', 'fireball')).toBeUndefined();
  });
  it('E9: whoever holds a two-handed weapon has a hand for a spell between the blows', () => {
    const enc = fight(armed(cleric, { weapons: ['greatsword'] }), true);
    expect(freeHands(enc, enc.combatants.maren!)).toBe(1);
    const after = act(enc, cure, SURE()).encounter;
    expect(held(after, 'maren')).toEqual(['greatsword']);
  });
  it('E10: a Shield and someone held in a grapple leave no hand', () => {
    const enc = fight(armed(cleric, { shield: true }), true);
    expect(why(enc, 'maren', 'cure-wounds')).toBeUndefined();
    enc.combatants.ogre!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'maren', escapeDc: 30 });
    expect(why(enc, 'maren', 'cure-wounds')).toBe('no-hand');
    expect(handsView(enc, enc.combatants.maren!)).toEqual({ held: [], shield: true, grapple: true, free: 0, handled: true, empty: false });
    // The interaction does not help where nothing is there to put away.
    delete enc.combatants.maren!.turn.handled;
    expect(why(enc, 'maren', 'cure-wounds')).toBe('no-hand');
  });
  it('E11: a spell of words alone is cast with full hands', () => {
    const words = allSpells().filter(({ index }) => content.spell(index)!.components?.join('') === 'V');
    expect(words.length).toBe(46);
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true }), true);
    const c = enc.combatants.maren!;
    for (const { index } of words) {
      c.kit!.asks[index] = 'V';
      expect(castingBlocked(enc, c, { source: 'class', name: index, index })?.code, index).toBeUndefined();
    }
  });
  it('E12: Subtle Spell needs no gestures', () => {
    const sorcerer = hero('kaan', 5);
    const c = armed(sorcerer, { weapons: ['dagger', 'spear'], held: ['dagger', 'spear'] });
    c.sheet!.metamagic = ['subtle-spell'];
    const enc = fight(c, true);
    const bolt = (extra = {}) => cast('kaan', 'fire-bolt', { targets: ['ogre'], ...extra });
    expect(code(() => act(enc, bolt(), SURE()))).toBe('no-hand');
    expect(() => act(enc, bolt({ metamagic: ['subtle-spell'] }), SURE())).not.toThrow();
  });
});

describe('hands outside the own turn', () => {
  /** The ogre swings at the Wizard, just hard enough for Shield to matter. */
  const attacked = (hands: string[]) => {
    const enc = turnOf(fight(armed(knowing(wizard, 'shield'), { weapons: ['dagger', 'mace'], held: hands })), 'ogre');
    const wiz = enc.combatants.tavi!;
    wiz.kit!.held = hands;
    const bonus = enc.combatants.ogre!.attacks![0]!.attackBonus;
    return act(enc, hit('ogre', 'tavi', enc.combatants.ogre!.attacks![0]!.name), d20s([wiz.ac - bonus, 10, 10], 1));
  };
  const shielded = (hands: string[]): boolean => eventsOf(attacked(hands).events, 'spell').some((event) => event.spell === 'shield');
  it('E13: a Reaction spell looks at the hands as they are', () => {
    expect(shielded(['dagger'])).toBe(true);
    expect(shielded(['dagger', 'mace'])).toBe(false);
  });
  it('E14: ending the turn with an empty hand opens the Reaction spell and closes the weapon to the Opportunity Attack', () => {
    const ending = (emptyHand: boolean) => {
      const c = armed(cleric, { weapons: ['mace'], shield: true });
      c.settings = { ...c.settings!, autoOpportunityAttack: true, ...(emptyHand ? { emptyHand } : {}) };
      return act(fight(c), { type: 'end_turn', actorId: 'maren' }).encounter;
    };
    const ready = ending(false);
    const empty = ending(true);
    expect(held(ready, 'maren')).toEqual(['mace']);
    expect(held(empty, 'maren')).toEqual([]);
    expect(why(ready, 'maren', 'cure-wounds')).toBe('no-hand');
    expect(why(empty, 'maren', 'cure-wounds')).toBeUndefined();
    const leaves = (enc: Encounter) => {
      const { x, y } = enc.combatants.ogre!.at!;
      const { events } = act(enc, { type: 'move', actorId: 'ogre', to: { x: x + 4, y } }, SURE());
      return eventsOf(events, 'attack').map((event) => event.attack);
    };
    expect(leaves(ready)).toEqual(['Mace']);
    expect(leaves(empty)).toEqual(['Unarmed Strike']);
  });
  it('takes the weapon in hand again at the end of the turn, where the interaction is left for it', () => {
    const over = (handled: boolean) => {
      const enc = fight(armed(cleric, { weapons: ['mace'], shield: true, held: [] }), handled);
      return held(act(enc, { type: 'end_turn', actorId: 'maren' }).encounter, 'maren');
    };
    expect(over(false)).toEqual(['mace']);
    expect(over(true)).toEqual([]);
  });
  it('drops what it holds when it falls Unconscious', () => {
    const enc = turnOf(fight(armed(cleric, { weapons: ['mace'], shield: true })), 'ogre');
    enc.combatants.maren!.hp = 1;
    const after = act(enc, hit('ogre', 'maren', enc.combatants.ogre!.attacks![0]!.name), d20s([19, 10, 10], 5)).encounter;
    expect(after.combatants.maren!.hp).toBe(0);
    expect(held(after, 'maren')).toEqual([]);
  });
});

describe('hands and the turn', () => {
  it('E15: whoever fights with two weapons draws the second again the turn after a spell', () => {
    let enc = fight(armed(hero('nira', 5), { weapons: ['shortsword', 'scimitar'], held: ['shortsword', 'scimitar'] }));
    enc = act(enc, cast('nira', 'cure-wounds', { slotLevel: 1, targets: ['nira'] }), SURE()).encounter;
    expect(held(enc, 'nira')).toHaveLength(1);
    enc = turnOf(turnOf(enc, 'ogre'), 'nira');
    enc = act(enc, hit('nira', 'ogre', 'shortsword'), SURE()).encounter;
    enc = act(enc, hit('nira', 'ogre', 'scimitar'), SURE()).encounter;
    expect([...held(enc, 'nira')].sort()).toEqual(['scimitar', 'shortsword']);
  });
  it('E16: the interaction comes back each turn, and is there once', () => {
    let enc = fight(armed(cleric, { weapons: ['mace'], bag: ['reliquary'], shield: true }));
    // Away with the mace: that was it, and the reliquary stays in the pack.
    expect(why(enc, 'maren', 'cure-wounds')).toBeUndefined();
    expect(why(enc, 'maren', 'bless')).toBe('no-hand');
    enc = act(enc, cure, SURE()).encounter;
    expect(why(enc, 'maren', 'bless')).toBe('no-hand');
    enc = turnOf(turnOf(enc, 'ogre'), 'maren');
    expect(enc.combatants.maren!.turn.handled).toBeUndefined();
    expect(why(enc, 'maren', 'bless')).toBeUndefined();
    enc = act(enc, cast('maren', 'bless', { slotLevel: 1, targets: ['maren'] }), SURE()).encounter;
    expect(held(enc, 'maren')).toEqual(['reliquary']);
  });
  it('an attack that drew nothing lets the weapon be put away for the spell that follows', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true }), true);
    const struck = act(enc, hit('maren', 'ogre', 'mace'), SURE()).encounter;
    expect(why(enc, 'maren', 'spiritual-weapon')).toBe('no-hand');
    expect(why(struck, 'maren', 'spiritual-weapon')).toBeUndefined();
    const drew = act(fight(armed(cleric, { weapons: ['mace'], shield: true, held: [] }), true), hit('maren', 'ogre', 'mace'), SURE()).encounter;
    expect(why(drew, 'maren', 'spiritual-weapon')).toBe('no-hand');
  });
  it('a thrown weapon leaves the hand', () => {
    const enc = fight(armed(cleric, { weapons: ['dagger'] }));
    const after = act(enc, hit('maren', 'ogre', 'dagger', { thrown: true }), SURE()).encounter;
    expect(held(after, 'maren')).toEqual([]);
    // What was picked up for one blow does not stay in the hand either.
    expect(held(act(enc, hit('maren', 'ogre', 'improvised-weapon'), SURE()).encounter, 'maren')).toEqual(['dagger']);
  });
  it('E17: a spell from a magic item asks for no gestures', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true }), true);
    const c = enc.combatants.maren!;
    expect(castingBlocked(enc, c, { source: 'item', name: 'Cure Wounds', index: 'cure-wounds' })).toBeUndefined();
  });
  it('E18: outside a fight nobody counts hands, and no table without the rule does', () => {
    const enc = fight(armed(cleric, { weapons: ['mace'], shield: true }), true);
    enc.mode = 'free';
    expect(why(enc, 'maren', 'cure-wounds')).toBeUndefined();
    expect(handsView(enc, enc.combatants.maren!)).toBeUndefined();
    const plain = arena([characterCombatant(cleric, content, 'near', 'party'), monster('ogre', 'ogre', 'near')]);
    expect(turnOptions(plain, 'maren')).not.toHaveProperty('hands');
    expect(JSON.stringify(act(plain, hit('maren', 'ogre', 'mace'), SURE()).encounter)).not.toMatch(/"(handled|swap|held|kit)"/);
  });
});

describe('the hands and the rest of the rules', () => {
  it('R12: what the options hold back is refused when it is asked for all the same, for the same reason', () => {
    let refused = 0;
    for (const id of ['tavi', 'maren', 'kaan', 'yaren', 'melis', 'aldric', 'nira'] as const) {
      const enc = fight(armed(hero(id, 9), { weapons: ['mace'], shield: true }), true);
      const options = turnOptions(enc, id);
      for (const { spell, code: reason } of options.withheld?.lacking ?? []) {
        expect(options.spells.map((entry) => entry.spell), `${id} ${spell}`).not.toContain(spell);
        const level = Math.max(content.spell(spell)!.level, 0);
        expect(code(() => act(enc, cast(id, spell, { ...(level > 0 ? { slotLevel: level } : {}), targets: ['ogre'] }), SURE())), `${id} ${spell}`).toBe(reason);
        refused += 1;
      }
    }
    expect(refused).toBeGreaterThan(50);
  });
  it('R15: a Beast has paws, and the Druid has its hands back afterwards', () => {
    const enc = fight(armed(hero('yaren', 5), { weapons: ['quarterstaff'], shield: true, held: ['quarterstaff'] }));
    const form = turnOptions(enc, 'yaren').features.find((entry) => entry.feature === 'wild-shape')!;
    const beast = act(enc, { type: 'feature', actorId: 'yaren', feature: 'wild-shape', choice: form.choices![0]! }, SURE()).encounter;
    expect(beast.combatants.yaren!.form).toBeDefined();
    expect(turnOptions(beast, 'yaren')).not.toHaveProperty('hands');
    delete beast.combatants.yaren!.form;
    expect(turnOptions(beast, 'yaren').hands).toMatchObject({ held: ['quarterstaff'] });
  });
  it('R16: a pact weapon is the focus of its Warlock, and Extra Attack changes weapons as it likes', () => {
    const warlock = armed(hero('zehra', 5), { weapons: ['longsword'] });
    warlock.sheet!.pactWeapon = 'longsword';
    warlock.sheet!.invocations = [];
    expect(why(fight(warlock, true), 'zehra', 'hold-person')).toBeUndefined();
    let enc = fight(armed(hero('lira', 5), { weapons: ['greatsword', 'flail', 'handaxe'] }));
    enc = act(enc, hit('lira', 'ogre', 'greatsword'), SURE()).encounter;
    enc = act(enc, hit('lira', 'ogre', 'handaxe', { thrown: true }), SURE()).encounter;
    expect(held(enc, 'lira')).toEqual(['greatsword']);
  });
});

describe('what playing the rule at a table brought up', () => {
  it('behind a Shield, a weapon is struck with only once the grappled creature is let go of', () => {
    const grappling = (shield: boolean) => {
      const enc = fight(armed(cleric, { weapons: ['mace'], shield, held: [] }));
      enc.combatants.ogre!.conditions.push({ id: 'grappled', source: 'grapple', sourceId: 'maren', escapeDc: 30 });
      return enc;
    };
    const holds = (enc: Encounter) => enc.combatants.ogre!.conditions.some(({ id }) => id === 'grappled');
    const struck = act(grappling(true), hit('maren', 'ogre', 'mace'), SURE()).encounter;
    expect(holds(struck)).toBe(false);
    expect(handsView(struck, struck.combatants.maren!)).toMatchObject({ held: ['mace'], shield: true, free: 0 });
    // A fist needs no hand of its own, and without a Shield there is one for the mace.
    expect(holds(act(grappling(true), hit('maren', 'ogre', 'unarmed'), SURE()).encounter)).toBe(true);
    expect(holds(act(grappling(false), hit('maren', 'ogre', 'mace'), SURE()).encounter)).toBe(true);
    // Nothing changes at a table without the rule.
    const plain = grappling(true);
    delete plain.combatants.maren!.kit;
    expect(holds(act(plain, hit('maren', 'ogre', 'mace'), SURE()).encounter)).toBe(true);
  });

  it('a spellcaster who wants a hand empty has one after every turn, from the first on', () => {
    const sorcerer = { ...hero('kaan', 5), settings: { ...hero('kaan', 5).settings, emptyHand: true } } as Character;
    let enc = fight(armed(sorcerer, { weapons: ['dagger'], bag: ['crystal'] }));
    expect(held(enc, 'kaan')).toEqual(['crystal']);
    for (let round = 1; round <= 3; round += 1) {
      enc = act(enc, cast('kaan', 'fireball', { slotLevel: 3, targets: ['ogre'] }), SURE()).encounter;
      enc.combatants.ogre!.hp = enc.combatants.ogre!.hpMax;
      enc = turnOf(act(enc, { type: 'end_turn', actorId: 'kaan' }, SURE()).encounter, 'kaan');
      expect(freeHands(enc, enc.combatants.kaan!), `round ${round}`).toBe(1);
    }
    // A choice made in the middle of the fight, with both in hand: the weapon goes, and the focus stays for the next spell.
    enc.combatants.kaan!.kit!.held = ['dagger', 'crystal'];
    expect(held(act(enc, { type: 'end_turn', actorId: 'kaan' }, SURE()).encounter, 'kaan')).toEqual(['crystal']);
  });

  it('keeps a hand empty from the start for the classes that fight with spells first, until their player says otherwise', () => {
    const kept = (id: Parameters<typeof hero>[0], emptyHand?: boolean) => {
      const who = hero(id, 5);
      const chosen = { ...who, settings: { ...who.settings, ...(emptyHand === undefined ? {} : { emptyHand }) } } as Character;
      const enc = fight(armed(chosen, { weapons: ['dagger'], bag: ['crystal'] }));
      const [view] = withComponentUses([characterView(chosen, content)], content);
      // The fight and the sheet say the same.
      expect(handsView(enc, enc.combatants[id]!)?.empty).toBe(view!.emptyHand);
      return view!.emptyHand;
    };
    expect(kept('kaan')).toBe(true);
    expect(kept('yaren')).toBe(true);
    expect(kept('kaan', false)).toBe(false);
    expect(kept('maren')).toBe(false);
    expect(kept('maren', true)).toBe(true);
    // Without the rule there is nothing to choose.
    expect(characterView(hero('kaan', 5), content)).not.toHaveProperty('emptyHand');
    const enc = fight(armed(hero('kaan', 5), { weapons: ['dagger'], bag: ['crystal'] }));
    expect(held(enc, 'kaan')).toEqual(['crystal']);
  });

  it('does not say that both hands are taken where only the focus is still in the pack', () => {
    // One who wants the staff in hand, and put it away for the spell.
    const druid = armed({ ...hero('yaren', 5), settings: { ...hero('yaren', 5).settings, emptyHand: false } } as Character, { weapons: ['quarterstaff'], shield: true });
    const healed = act(fight(druid), cast('yaren', 'cure-wounds', { slotLevel: 1, targets: ['yaren'] }), SURE()).encounter;
    expect(freeHands(healed, healed.combatants.yaren!)).toBe(1);
    const lacks = (enc: Encounter, id: string, spell: string) => turnOptions(enc, id).withheld?.lacking?.find((entry) => entry.spell === spell);
    expect(lacks(healed, 'yaren', 'shillelagh')).toMatchObject({ code: 'no-hand', stowed: true });
    const c = healed.combatants.yaren!;
    const why = castingBlocked(healed, c, c.sheet!.spells.find(({ index }) => index === 'shillelagh')!)!;
    expect(refusal('tr', why.message, why.code)).toMatch(/odağın elde olması gerekir/);
    expect(lacks(fight(armed(cleric, { weapons: ['mace'], shield: true }), true), 'maren', 'cure-wounds')).not.toHaveProperty('stowed');
  });
});
