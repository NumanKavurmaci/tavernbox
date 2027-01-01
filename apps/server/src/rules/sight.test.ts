import { applyCommand, autoTurn, canHideAt, concealedFrom, inShadow, isHidden, obscuredAt, passivePerception, sees, stealthOf, turnOptions, type CombatCommand, type Combatant, type Encounter, type Rng } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { field, on, walkTo, wall, who } from './board-helpers.ts';
import { arena, cast, code, content, d20s, eventsOf, hero, hit, knowing, monster, noDice, pc, turnOf } from './helpers.ts';

/**
 * Who sees whom (combat/sight.ts). An Invisible creature is out of sight
 * unless something outlines it, a Blinded one sees nothing, and nobody sees
 * through Total Cover. The rules ask there and nowhere else.
 */

/** Without Tactical Mind, which would save a check that is meant to fail. */
const lira = (): Combatant => {
  const c = pc(hero('lira', 5));
  return { ...c, settings: { ...c.settings!, autoTacticalMind: false } };
};
const ogre = (id = 'o') => monster('ogre', id, 'near');
const invisible = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'invisible', source: 'invisibility' }] });
const blinded = (c: Combatant): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'blinded', source: 'a spell' }] });
const outlined = (c: Combatant): Combatant => ({ ...c, effects: [...c.effects, { id: 'faerie-fire', sourceId: 'someone' }] });
const act = (enc: Encounter, command: CombatCommand, dice: Rng = noDice) => applyCommand(enc, command, dice);
const rollOf = (enc: Encounter, attacker: string, target: string, weapon: string) => eventsOf(act(turnOf(enc, attacker), hit(attacker, target, weapon), d20s([12, 12])).events, 'attack')[0]!.roll;

describe('sight', () => {
  it('gives the unseen attacker Advantage and the attack on an unseen target Disadvantage', () => {
    expect(rollOf(arena([invisible(lira()), ogre()]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'advantage', advantage: ['unseen attacker'] });
    expect(rollOf(arena([lira(), invisible(ogre())]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'disadvantage', disadvantage: ['unseen target'] });
    // Faerie Fire shows where an Invisible creature is: it hides nothing, and the fire helps whoever attacks it.
    expect(rollOf(arena([outlined(invisible(lira())), ogre()]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'normal', advantage: [] });
    expect(rollOf(arena([lira(), outlined(invisible(ogre()))]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'advantage', advantage: ['Faerie Fire'], disadvantage: [] });
  });

  it('says who sees whom: not the Invisible, not through a wall, and a Blinded creature nobody', () => {
    const open = field([on(lira(), 3, 4), on(ogre(), 8, 4)]);
    expect(sees(open, who(open, 'lira'), who(open, 'o'))).toBe(true);
    // The wall of board-helpers stands at x = 5 between them.
    const walled = field([on(lira(), 4, 4), on(monster('goblin-warrior', 'g', 'near'), 6, 4)], wall());
    expect(sees(walled, who(walled, 'lira'), who(walled, 'g'))).toBe(false);
    expect(concealedFrom(walled, who(walled, 'lira'), who(walled, 'g')), 'a wall is cover, not concealment').toBe(false);

    const hid = field([on(lira(), 3, 4), on(invisible(ogre()), 8, 4), on(blinded(monster('goblin-warrior', 'g', 'near')), 8, 6), on(outlined(invisible(ogre('o2'))), 8, 8)]);
    const [l, o, g, o2] = ['lira', 'o', 'g', 'o2'].map((id) => who(hid, id)) as [Combatant, Combatant, Combatant, Combatant];
    expect([sees(hid, l, o), sees(hid, o, l), sees(hid, l, o2)]).toEqual([false, true, true]);
    expect([sees(hid, g, l), sees(hid, l, g)]).toEqual([false, true]);
    expect([concealedFrom(hid, l, o), concealedFrom(hid, l, o2), concealedFrom(hid, g, l)]).toEqual([true, false, false]);
  });

  it('draws an Opportunity Attack only from an enemy that sees the creature leave', () => {
    const leaves = (mover: Combatant, foe: Combatant) => {
      const enc = field([on(mover, 5, 6), on(foe, 6, 6)]);
      return eventsOf(act(enc, walkTo('lira', 2, 6), d20s([2, 2])).events, 'attack').length;
    };
    const goblin = monster('goblin-warrior', 'g', 'near');
    expect(leaves(lira(), goblin)).toBe(1);
    expect(leaves(invisible(lira()), goblin)).toBe(0);
    expect(leaves(outlined(invisible(lira())), goblin)).toBe(1);
    expect(leaves(lira(), blinded(goblin))).toBe(0);
  });

  it('knows the hidden from the Invisible, and shadow from open ground', () => {
    const open = arena([lira(), ogre()]);
    const dim = arena([lira(), ogre()], { canHide: true });
    const actor = who(open, 'lira');
    expect([canHideAt(open, actor), canHideAt(dim, actor)]).toEqual([false, true]);
    expect([inShadow(open, actor), inShadow(dim, actor)]).toEqual([false, true]);
    expect(inShadow({ ...open, mode: 'free' }, actor), 'between fights nobody asks').toBe(true);
    expect([isHidden(invisible(actor)), isHidden({ ...actor, conditions: [{ id: 'invisible', source: 'hidden' }] })]).toEqual([false, true]);
    expect(() => act(turnOf(open, 'lira'), { type: 'action', actorId: 'lira', action: 'hide' })).toThrow(/in plain sight of an enemy/);
  });
});

/** The same fight in another light. */
const lit = (enc: Encounter, light: 'dim' | 'dark'): Encounter => ({ ...enc, light });

describe('light and the senses', () => {
  it('gives every creature the senses of its species or its stat block', () => {
    const senses = (c: Combatant) => c.senses;
    expect([senses(lira()), senses(pc(hero('tavi', 5))), senses(pc(hero('korg', 5)))]).toEqual([undefined, { darkvision: 60 }, { darkvision: 120 }]);
    expect([senses(ogre()), senses(monster('bat', 'b', 'near')), senses(monster('young-red-dragon', 'd', 'near')), senses(monster('bandit', 'x', 'near'))]).toEqual([
      { darkvision: 60 },
      { blindsight: 60 },
      { darkvision: 120, blindsight: 30 },
      undefined,
    ]);
  });

  it('hides in Darkness whoever has no Darkvision to see with, and Dim Light nobody', () => {
    const open = field([on(lira(), 3, 4), on(pc(hero('tavi', 5)), 3, 6), on(ogre(), 8, 4), on(monster('bandit', 'x', 'near'), 12, 4)]);
    const [l, t, o] = ['lira', 'tavi', 'o'].map((id) => who(open, id)) as [Combatant, Combatant, Combatant];
    expect([obscuredAt(open, l, o), obscuredAt(lit(open, 'dim'), l, o), obscuredAt(lit(open, 'dark'), l, o)]).toEqual(['none', 'lightly', 'heavily']);
    // Darkvision makes Dim Light of Darkness and Bright Light of Dim Light, as far as it reaches: the Ogre is 25 feet from the elf.
    expect([obscuredAt(lit(open, 'dim'), t, o), obscuredAt(lit(open, 'dark'), t, o)]).toEqual(['none', 'lightly']);
    const dim = lit(open, 'dim');
    expect([sees(dim, l, o), sees(dim, o, l)]).toEqual([true, true]);
    const dark = lit(open, 'dark');
    expect([sees(dark, l, o), sees(dark, o, l), sees(dark, t, o)]).toEqual([false, true, true]);
    // The Bandit stands 45 feet from the elf, within its Darkvision; the Ogre's ends 20 feet short of the Bandit... and a Bandit sees nobody.
    const bandit = who(dark, 'x');
    expect([sees(dark, t, bandit), sees(dark, bandit, t), sees(dark, bandit, o)]).toEqual([true, false, false]);
    const far = field([on(pc(hero('tavi', 5)), 0, 4), on(ogre(), 13, 4)]);
    expect([sees(lit(far, 'dark'), who(far, 'tavi'), who(far, 'o')), sees(lit(far, 'dim'), who(far, 'tavi'), who(far, 'o'))], 'Darkvision ends at 60 feet').toEqual([false, true]);
  });

  it('turns the dark into Advantage and Disadvantage on attack rolls', () => {
    const dark = (combatants: Combatant[]) => lit(arena(combatants), 'dark');
    // The human does not see the Ogre; the Ogre sees the human.
    expect(rollOf(dark([lira(), ogre()]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'disadvantage', disadvantage: ['unseen target'], advantage: [] });
    // Neither sees the other: the two cancel out.
    expect(rollOf(dark([lira(), monster('bandit', 'o', 'near')]), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'normal', advantage: ['unseen attacker'], disadvantage: ['unseen target'] });
    // The dwarf sees the Bandit, who does not see the dwarf.
    expect(rollOf(dark([pc(hero('korg', 5)), monster('bandit', 'o', 'near')]), 'korg', 'o', 'greataxe')).toMatchObject({ mode: 'advantage', advantage: ['unseen attacker'] });
    expect(rollOf(lit(arena([lira(), ogre()]), 'dim'), 'lira', 'o', 'greatsword')).toMatchObject({ mode: 'normal', advantage: [], disadvantage: [] });
  });

  it('lets Blindsight and Truesight make out what is within their reach', () => {
    const enc = lit(field([on(invisible(lira()), 3, 4), on(monster('young-red-dragon', 'd', 'near'), 5, 4), on(monster('bat', 'b', 'near'), 12, 4), on(blinded(monster('bat', 'b2', 'near')), 4, 2)]), 'dark');
    const [l, d, b, b2] = ['lira', 'd', 'b', 'b2'].map((id) => who(enc, id)) as [Combatant, Combatant, Combatant, Combatant];
    // The dragon's Blindsight reaches 30 feet, the Bat's 60: the Invisible human in the dark hides from neither, and a Blinded Bat still finds its way.
    expect([sees(enc, d, l), sees(enc, b, l), sees(enc, b2, l), concealedFrom(enc, d, l)]).toEqual([true, true, true, false]);
    // Truesight sees the Invisible and sees in Darkness.
    const seer: Combatant = { ...ogre('s'), senses: { truesight: 30 } };
    const table = lit(field([on(invisible(lira()), 3, 4), on(seer, 6, 4), on({ ...ogre('s2'), senses: { truesight: 10 } }, 9, 4)]), 'dark');
    expect([sees(table, who(table, 's'), who(table, 'lira')), sees(table, who(table, 's2'), who(table, 'lira'))]).toEqual([true, false]);
  });

  it('asks a spell cast at a creature from afar for a target its caster sees; a spell attack and a touch need none', () => {
    const table = (ogreOf: (c: Combatant) => Combatant = (c) => c) => field([on(pc(knowing(hero('kaan', 9), 'hold-monster', 'fire-bolt', 'shocking-grasp')), 3, 4), on(ogreOf(ogre()), 4, 4), on(lira(), 3, 5)]);
    const offered = (enc: Encounter, spell: string) => turnOptions(enc, 'kaan').spells.find((option) => option.spell === spell)?.targets ?? [];
    for (const enc of [table(invisible), lit(table(), 'dark')]) {
      expect(offered(enc, 'hold-monster'), 'the Ogre is not offered').not.toContain('o');
      expect(code(() => act(enc, cast('kaan', 'hold-monster', { slotLevel: 5, targets: ['o'] }), d20s([2])))).toBe('unseen-target');
      expect(offered(enc, 'fire-bolt')).toContain('o');
      expect(eventsOf(act(enc, cast('kaan', 'fire-bolt', { targets: ['o'] }), d20s([12, 9], 3)).events, 'attack')[0]).toMatchObject({ roll: { disadvantage: expect.arrayContaining(['unseen target']) } });
      expect(offered(enc, 'shocking-grasp')).toContain('o');
    }
    // A friend that hid is hidden from its enemies, not from its own side; one a spell made Invisible nobody sees.
    const hid = (source: string) => {
      const enc = table();
      who(enc, 'lira').conditions.push({ id: 'invisible', source });
      return [sees(enc, who(enc, 'kaan'), who(enc, 'lira')), sees(enc, who(enc, 'o'), who(enc, 'lira'))];
    };
    expect([hid('hidden'), hid('invisibility')]).toEqual([[true, false], [false, false]]);
    // In the dark the Sorcerer sees no friend either; what it casts on itself it can always cast.
    expect(sees(lit(table(), 'dark'), who(table(), 'kaan'), who(table(), 'kaan'))).toBe(true);
    expect(offered(table(), 'hold-monster')).toContain('o');
  });

  it('counts Darkness as shadow for whoever needs one', () => {
    const open = arena([lira(), ogre()]);
    expect([inShadow(lit(open, 'dim'), who(open, 'lira')), inShadow(lit(open, 'dark'), who(open, 'lira'))]).toEqual([true, true]);
  });
});

describe('Hide and Search', () => {
  const hide = (actorId = 'lira'): CombatCommand => ({ type: 'action', actorId, action: 'hide' });
  const search = (actorId: string): CombatCommand => ({ type: 'action', actorId, action: 'search' });
  const offers = (enc: Encounter, id: string) => turnOptions(enc, id).standardActions.map((option) => option.action);
  /** The Fighter behind the wall of board-helpers (x = 5, y = 3 to 5) or beside it, and an enemy on the other side at 6, 4. */
  const table = (x: number, y: number, foe: Combatant = monster('goblin-warrior', 'g', 'near')) => field([on(lira(), x, y), on(foe, 6, 4)], wall());

  it('lets a creature hide behind Three-Quarters or Total Cover from every enemy, and nowhere in plain sight', () => {
    // Total Cover at 4, 4; Three-Quarters at 4, 1; in the open at 4, 9.
    for (const [x, y, can] of [[4, 4, true], [4, 1, true], [4, 9, false]] as const) {
      const enc = table(x, y);
      expect([canHideAt(enc, who(enc, 'lira')), offers(enc, 'lira').includes('hide')], `at ${x}, ${y}`).toEqual([can, can]);
    }
    expect(code(() => act(table(4, 9), hide(), d20s([18])))).toBe('no-cover');
    // One enemy with a clear view is enough.
    const flanked = field([on(lira(), 4, 4), on(monster('goblin-warrior', 'g', 'near'), 6, 4), on(ogre(), 2, 8)], wall());
    expect(canHideAt(flanked, who(flanked, 'lira'))).toBe(false);
    // An enemy that is out cold watches nobody.
    who(flanked, 'o').conditions.push({ id: 'unconscious', source: 'a spell' });
    expect(canHideAt(flanked, who(flanked, 'lira'))).toBe(true);
  });

  it('lets a creature hide in Darkness from eyes that do not see in it, and takes the Game Master\'s word for a scene', () => {
    const open = (foe: Combatant) => lit(field([on(lira(), 3, 4), on(foe, 8, 4)]), 'dark');
    const fromBandit = open(monster('bandit', 'x', 'near'));
    const fromOgre = open(ogre());
    expect([canHideAt(fromBandit, who(fromBandit, 'lira')), canHideAt(fromOgre, who(fromOgre, 'lira'))]).toEqual([true, false]);
    // Faerie Fire shows the creature wherever it stands.
    expect(canHideAt(fromBandit, outlined(who(fromBandit, 'lira')))).toBe(false);
    const full = arena([lira(), ogre()], { canHide: true });
    const none = { ...table(4, 4), noHiding: true as const };
    expect([canHideAt(full, who(full, 'lira')), canHideAt(none, who(none, 'lira'))]).toEqual([true, false]);
    expect(code(() => act(none, hide(), d20s([18])))).toBe('no-cover');
  });

  it('keeps the total of the Stealth check, and fails against a Passive Perception above it', () => {
    // The Fighter's Stealth is +1: a 14 on the die reaches DC 15.
    const failed = act(table(4, 4), hide(), d20s([13]));
    expect([isHidden(who(failed.encounter, 'lira')), eventsOf(failed.events, 'check')[0]]).toMatchObject([false, { check: 'stealth', dc: 15, success: false, reason: 'Hide' }]);
    const hid = act(table(4, 4), hide(), d20s([16])).encounter;
    expect([isHidden(who(hid, 'lira')), stealthOf(who(hid, 'lira'))]).toEqual([true, 17]);
    // A Spy's Passive Perception is 16: a total of 15 is a success it notices, 16 is one it does not.
    const spy = () => monster('spy', 'g', 'near');
    expect(passivePerception(table(4, 4, spy()), spy(), lira())).toBe(16);
    const noticed = act(table(4, 4, spy()), hide(), d20s([14]));
    expect([isHidden(who(noticed.encounter, 'lira')), eventsOf(noticed.events, 'feature')]).toMatchObject([false, [{ feature: 'noticed', combatantId: 'g', targets: ['lira'] }]]);
    expect(isHidden(who(act(table(4, 4, spy()), hide(), d20s([15])).encounter, 'lira'))).toBe(true);
    // In Dim Light the Spy peers: 5 less.
    expect(passivePerception(lit(table(4, 4, spy()), 'dim'), spy(), lira())).toBe(11);
  });

  it('ends the hiding of whoever stands in plain sight when a turn ends, and of nobody behind cover', () => {
    const hid = act(table(4, 4), hide(), d20s([16])).encounter;
    const stayed = act(hid, { type: 'end_turn', actorId: 'lira' }, d20s([])).encounter;
    expect(isHidden(who(stayed, 'lira'))).toBe(true);
    const walked = act(act(hid, walkTo('lira', 4, 9), d20s([])).encounter, { type: 'end_turn', actorId: 'lira' }, d20s([])).encounter;
    expect(isHidden(who(walked, 'lira'))).toBe(false);
  });

  it('finds with Search every hidden enemy whose Stealth total the Perception check reaches', () => {
    const hidden = (c: Combatant, stealth: number): Combatant => ({ ...c, conditions: [...c.conditions, { id: 'invisible', source: 'hidden', stealth }] });
    const enc = field([on(lira(), 3, 4), on(hidden(monster('goblin-warrior', 'g', 'near'), 14), 6, 4), on(hidden(monster('goblin-warrior', 'g2', 'near'), 19), 6, 8), on(ogre(), 9, 4)], wall());
    expect(offers(enc, 'lira')).toContain('search');
    // Perception +4: a 10 on the die finds the one that rolled 14, a 15 both.
    const one = act(enc, search('lira'), d20s([10]));
    expect(eventsOf(one.events, 'check')[0]).toMatchObject({ check: 'perception', dc: 14, success: true, reason: 'Search' });
    expect([isHidden(who(one.encounter, 'g')), isHidden(who(one.encounter, 'g2'))]).toEqual([false, true]);
    const both = act(enc, search('lira'), d20s([15])).encounter;
    expect([isHidden(who(both, 'g')), isHidden(who(both, 'g2')), who(both, 'lira').turn.actions]).toEqual([false, false, 0]);
    const neither = act(enc, search('lira'), d20s([9])).encounter;
    expect([isHidden(who(neither, 'g')), isHidden(who(neither, 'g2'))]).toEqual([true, true]);
    // In Dim Light the search has Disadvantage.
    expect(eventsOf(act(lit(enc, 'dim'), search('lira'), d20s([15, 3])).events, 'check')[0]).toMatchObject({ success: false, roll: { disadvantage: ['Lightly Obscured'] } });
    // With nobody hiding there is nothing to look for.
    const plain = field([on(lira(), 3, 4), on(ogre(), 9, 4)]);
    expect([offers(plain, 'lira').includes('search'), code(() => act(plain, search('lira'), d20s([15])))]).toEqual([false, 'nothing-hidden']);
  });

  it('has an enemy that sees none of its foes look for the one that hid', () => {
    const hid = act(table(4, 4, ogre('g')), hide(), d20s([16])).encounter;
    const turn = autoTurn(act(hid, { type: 'end_turn', actorId: 'lira' }, d20s([])).encounter, d20s([20, 20, 20], 3));
    expect(eventsOf(turn.events, 'action').map((event) => event.action)).toContain('search');
    expect(isHidden(who(turn.encounter, 'lira'))).toBe(false);
  });

  it('cannot hide from Tremorsense within its reach', () => {
    const feeler: Combatant = { ...monster('goblin-warrior', 'g', 'near'), senses: { tremorsense: 60 } };
    const enc = field([on(lira(), 4, 1), on(feeler, 6, 4)], wall());
    expect(canHideAt(enc, who(enc, 'lira'))).toBe(false);
  });
});

describe('enemies that hide', () => {
  const goblin = () => monster('goblin-warrior', 'g', 'near');
  const actions = (events: Parameters<typeof eventsOf>[0]) => eventsOf(events, 'action').map((event) => [event.action, event.bonus]);

  it('reads Nimble Escape and Cunning Action as standard actions for a Bonus Action, and offers them to whoever plays the monster', () => {
    expect(goblin().passives?.bonusActions).toEqual(['disengage', 'hide']);
    expect(monster('spy', 's', 'near').passives?.bonusActions).toEqual(['dash', 'disengage', 'hide']);
    expect(monster('shadow', 's', 'near').passives?.bonusActions).toEqual(['hide']);
    expect(content.monster('goblin-warrior')!.notes?.join(' ') ?? '').not.toContain('Nimble Escape');
    // Behind the wall of board-helpers the goblin can hide; in the open it has only its Disengage.
    const quick = (enc: Encounter) => turnOptions(turnOf(enc, 'g'), 'g').standardActions.filter((option) => option.bonus).map((option) => option.action);
    expect(quick(field([on(lira(), 4, 4), on(goblin(), 6, 4)], wall()))).toEqual(['disengage', 'hide']);
    expect(quick(field([on(lira(), 4, 9), on(goblin(), 6, 4)], wall()))).toEqual(['disengage']);
  });

  it('has a goblin step out to shoot, go back behind the wall and hide, and shoot from hiding the turn after', () => {
    // The wall stands at x = 5, y = 3 to 5: from 13, 4 the goblin has no shot at Lira on 2, 4, and she is too far to run up to.
    const enc = turnOf(field([on(lira(), 2, 4), on(goblin(), 13, 4)], wall()), 'g');
    const first = autoTurn(enc, d20s([12, 18], 3));
    expect(eventsOf(first.events, 'attack')).toMatchObject([{ attackerId: 'g', attack: 'Shortbow' }]);
    expect(actions(first.events)).toEqual([['hide', true]]);
    expect(isHidden(who(first.encounter, 'g'))).toBe(true);
    expect(sees(first.encounter, who(first.encounter, 'lira'), who(first.encounter, 'g'))).toBe(false);
    // Out of hiding its arrow has Advantage, and the shot gives it away; then it hides again.
    const second = autoTurn(act(first.encounter, { type: 'end_turn', actorId: 'lira' }, d20s([])).encounter, d20s([12, 12, 18], 3));
    expect(eventsOf(second.events, 'attack')[0]!.roll).toMatchObject({ mode: 'advantage', advantage: ['unseen attacker'] });
    expect(actions(second.events)).toEqual([['hide', true]]);
    expect(isHidden(who(second.encounter, 'g'))).toBe(true);
  });

  it('hides nowhere in plain sight, and not with an enemy on it', () => {
    // Open ground: nowhere to go.
    const open = autoTurn(turnOf(field([on(lira(), 2, 4), on(goblin(), 13, 4)]), 'g'), d20s([12, 18], 3));
    expect(actions(open.events)).toEqual([]);
    // Behind the wall, but Korg stands next to it.
    const pressed = autoTurn(turnOf(field([on(lira(), 2, 4), on(goblin(), 12, 4), on(pc(hero('korg', 5)), 13, 4)], wall()), 'g'), d20s([12, 12, 18], 3));
    expect(actions(pressed.events)).toEqual([]);
    expect(isHidden(who(pressed.encounter, 'g'))).toBe(false);
  });

  it('leaves a character the game plays for an absent player where it stands', () => {
    const rogue = pc(hero('doran', 5));
    const enc = turnOf(field([on(rogue, 8, 4), on(ogre(), 2, 4)], wall()), rogue.id);
    expect(actions(autoTurn(enc, d20s([12, 12, 12, 12], 3)).events).filter(([action]) => action === 'hide')).toEqual([]);
  });
});
