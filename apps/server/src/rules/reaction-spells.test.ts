import { REACTION_SPELLS, SPELLS, applyCombatant, componentCost, partyAtRest, sheetOf, turnOptions, type Character, type CharacterSettings, type CombatCommand, type Combatant, type Encounter } from '@dnd/rules-engine';
import { allSpells } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { field, on, terrace } from './board-helpers.ts';
import { act, arena, cast as casting, content, d20s, eventsOf, foe, hero, knowing, monster, pc, poor, turnOf, type Step } from './helpers.ts';

/**
 * The spells the engine casts as a Reaction (`REACTION_SPELLS` in
 * combat/core.ts): what they share is asked and paid in one place, so one
 * list of obstacles is tried against every one of them.
 */

interface Scene {
  spell: string;
  reactor: string;
  /** The player's switch for the spell, turned off. */
  off: Partial<CharacterSettings>;
  fight(): Encounter;
  /** The blow that calls for the spell. */
  blow(enc: Encounter): Step;
}

const SCENES: Scene[] = [
  {
    // A Goblin's 14 hits Armor Class 12 and misses 17.
    spell: 'shield',
    reactor: 'tavi',
    off: { autoShield: false },
    fight: () => arena([monster('goblin-warrior', 'g1', 'near'), pc(hero('tavi'))]),
    blow: (enc) => act(enc, { type: 'attack', actorId: 'g1', targetId: 'tavi', weapon: 'Scimitar' }, d20s([10], 3)),
  },
  {
    // An Ogre's Greatclub for 2d8 + 4, and a Dexterity save of the Ogre if the rebuke comes.
    spell: 'hellish-rebuke',
    reactor: 'zehra',
    off: { autoHellishRebuke: false },
    fight: () => turnOf(arena([pc(hero('zehra', 5)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'near')]), 'o2'),
    blow: (enc) => act(enc, { type: 'attack', actorId: 'o2', targetId: 'zehra', weapon: 'Greatclub' } satisfies CombatCommand, d20s([15, 3], 4)),
  },
  {
    // An enemy Druid's Thunderwave blows the Bard off a terrace 20 feet high.
    spell: 'feather-fall',
    reactor: 'melis',
    off: { reactions: { 'feather-fall': false } },
    fight: () => field([on(foe(hero('yaren', 5)), 8, 6), on(pc(knowing(hero('melis', 5), 'feather-fall')), 7, 6)], terrace(4)),
    blow: (enc) => act(enc, casting('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 5, y: 6.5 } }), d20s([2], 6)),
  },
  {
    // An enemy Druid calls a Moonbeam down on the Wizard, who has only slots of the 3rd level left: the Druid's Constitution save, then the Wizard's if the beam comes.
    spell: 'counterspell',
    reactor: 'tavi',
    off: { reactions: { counterspell: false } },
    fight: () => {
      const enc = field([on(foe(hero('yaren', 5)), 8, 6), on(pc(knowing(hero('tavi', 5), 'counterspell')), 3, 6)]);
      enc.combatants.tavi!.slots = [0, 0, 2];
      return enc;
    },
    blow: (enc) => act(enc, casting('yaren', 'moonbeam', { slotLevel: 2, at: { x: 3.5, y: 6.5 } }), d20s([2, 2], 4)),
  },
];

/** What keeps a creature from casting any spell as a Reaction. */
const OBSTACLES: Record<string, (c: Combatant, scene: Scene) => void> = {
  'its Reaction is spent': (c) => void (c.reactionUsed = true),
  'it can take no Reactions': (c) => void c.effects.push({ id: 'no-reactions', sourceId: 'someone' }),
  'it is raging': (c) => void c.effects.push({ id: 'rage', sourceId: c.id }),
  'it has no slot left': (c) => void (c.slots = c.slots!.map(() => 0)),
  'the player has switched the spell off': (c, scene) => void (c.settings = { ...c.settings!, ...scene.off }),
};

const cast = (step: Step, scene: Scene) => eventsOf(step.events, 'spell').filter((event) => event.spell === scene.spell);

describe('a spell cast as a Reaction', () => {
  for (const scene of SCENES) {
    it(`${scene.spell}: cast when its moment comes, with the lowest slot and the Reaction`, () => {
      const enc = scene.fight();
      const lowest = enc.combatants[scene.reactor]!.slots!.findIndex((left) => left > 0);
      const step = scene.blow(enc);
      expect(cast(step, scene)).toMatchObject([{ casterId: scene.reactor, slotLevel: lowest + 1, narrative: false }]);
      const after = step.encounter.combatants[scene.reactor]!;
      expect(after.reactionUsed).toBe(true);
      expect(after.slots![lowest]).toBe(enc.combatants[scene.reactor]!.slots![lowest]! - 1);
    });

    for (const [why, hinder] of Object.entries(OBSTACLES)) {
      it(`${scene.spell}: not cast when ${why}`, () => {
        const enc = scene.fight();
        hinder(enc.combatants[scene.reactor]!, scene);
        const slots = [...enc.combatants[scene.reactor]!.slots!];
        const step = scene.blow(enc);
        expect(cast(step, scene)).toEqual([]);
        expect(step.encounter.combatants[scene.reactor]!.slots).toEqual(slots);
      });
    }

    it(`${scene.spell}: a casting without a slot is spent before a slot`, () => {
      const enc = scene.fight();
      const reactor = enc.combatants[scene.reactor]!;
      reactor.sheet = { ...reactor.sheet!, spells: reactor.sheet!.spells.map((known) => (known.index === scene.spell ? { ...known, freeCast: 'gift' } : known)) };
      reactor.resources = { ...reactor.resources, gift: 1 };
      const slots = [...reactor.slots!];
      const step = scene.blow(enc);
      expect(cast(step, scene)).toMatchObject([{ slotLevel: 0 }]);
      expect(step.encounter.combatants[scene.reactor]).toMatchObject({ slots, reactionUsed: true });
      expect(step.encounter.combatants[scene.reactor]!.resources!.gift).toBe(0);
    });
  }

  it('is a Reaction spell of the rules, known to the spell table and switched from the sheet', () => {
    expect(Object.keys(REACTION_SPELLS).sort()).toEqual(SCENES.map((scene) => scene.spell).sort());
    for (const [index, spell] of Object.entries(REACTION_SPELLS)) {
      expect(content.spell(index)?.castingTime, index).toBe('reaction');
      expect(SPELLS[index]?.time, index).toBe('reaction');
      expect(['hit', 'damaged', 'falling', 'casting'], index).toContain(spell.when);
    }
  });
});

describe('what a spell leaves behind', () => {
  const origin = (enc: Encounter, id: string, what: string) =>
    [...enc.combatants[id]!.effects, ...enc.combatants[id]!.conditions].find((state) => state.id === what)?.origin;

  it('remembers the spell and the slot level it was cast at', () => {
    const enc = arena([pc(hero('maren', 5)), pc(hero('lira', 5)), monster('ogre', 'o1', 'far')]);
    const blessed = act(enc, { type: 'cast', actorId: 'maren', spell: 'bless', targets: ['maren', 'lira'], slotLevel: 2 }, d20s([]));
    for (const id of ['maren', 'lira']) expect(origin(blessed.encounter, id, 'bless')).toEqual({ spell: 'bless', level: 2 });
    // A condition too, at the spell's own level when nothing more is spent.
    const held = act(arena([pc(hero('maren', 5)), monster('bandit', 'b', 'far')]), { type: 'cast', actorId: 'maren', spell: 'hold-person', targets: ['b'] }, d20s([2]));
    expect(origin(held.encounter, 'b', 'paralyzed')).toEqual({ spell: 'hold-person', level: 2 });
  });

  it('does not put its name on what merely follows from it', () => {
    // The Fireball drops Lira; that she lies Unconscious is not the spell's lasting magic.
    const enc = turnOf(arena([pc(hero('lira', 5)), foe(hero('tavi', 5))]), 'tavi');
    enc.combatants.lira!.hp = 1;
    const burned = act(enc, { type: 'cast', actorId: 'tavi', spell: 'fireball', targets: ['lira'] }, d20s([2], 2));
    const lira = burned.encounter.combatants.lira!;
    expect(lira.conditions.map((state) => state.id)).toContain('unconscious');
    expect(lira.conditions.every((state) => state.origin === undefined)).toBe(true);
  });

  it('counts a spell cast as a Reaction as magic: Magic Resistance helps against a Hellish Rebuke', () => {
    const enc = turnOf(arena([pc(hero('zehra', 5)), monster('satyr', 's', 'near')]), 's');
    const weapon = enc.combatants.s!.attacks![0]!.name;
    const step = act(enc, { type: 'attack', actorId: 's', targetId: 'zehra', weapon }, d20s([19, 3, 4], 4));
    expect(eventsOf(step.events, 'spell').map((event) => event.spell)).toEqual(['hellish-rebuke']);
    expect(eventsOf(step.events, 'save')[0]!.roll!.advantage).toEqual(['Magic Resistance']);
  });
});

describe('Material components with a price', () => {
  it('reads the price off the wording of the rules', () => {
    expect(componentCost('a diamond worth 300+ GP, which the spell consumes')).toEqual({ gp: 300, spent: 300 });
    expect(componentCost('a pearl worth 100+ GP')).toEqual({ gp: 100 });
    // Priced "each": as many as the wording names. Only what is consumed is spent.
    expect(componentCost('a pair of platinum rings worth 50+ GP each, which you and the target must wear for the duration')).toEqual({ gp: 100 });
    expect(componentCost('incense worth 250+ GP, which the spell consumes, and four ivory strips worth 50+ GP each')).toEqual({ gp: 450, spent: 250 });
    expect(componentCost('a chest constructed from rare materials worth 5,000+ GP, and a Tiny replica of the chest made from the same materials worth 50+ GP')).toEqual({ gp: 5050 });
    // No price, and the Holy Symbol its bearer carries anyway.
    expect(componentCost('a pinch of sulfur')).toBeUndefined();
    expect(componentCost('a Holy Symbol worth 5+ GP')).toBeUndefined();
    expect(componentCost(undefined)).toBeUndefined();
  });

  it('prices Astral Projection for each of its travellers, and spends all of it', () => {
    expect(componentCost(content.spell('astral-projection')!.material)).toEqual({ gp: 1100, spent: 1100, each: true });
    const maren = hero('maren', 18);
    const wizard = { ...maren, gp: 2500, build: { ...maren.build, preparedSpells: [...(maren.build.preparedSpells ?? []).slice(1), 'astral-projection'] } };
    const road = partyAtRest([wizard, hero('lira', 5), hero('korg', 5)], content);
    const cast = (...targets: string[]) => act(road, { type: 'cast', actorId: 'maren', spell: 'astral-projection', targets });
    expect(cast().encounter.combatants.maren!.gp).toBe(1400);
    expect(cast('lira').encounter.combatants.maren!.gp).toBe(300);
    expect(() => cast('lira', 'korg')).toThrow('worth 3300 GP');
  });

  it('knows what every priced spell of the rule data costs', () => {
    const known = allSpells().filter((spell) => spell.level <= 6).map((spell) => content.spell(spell.index)!);
    const priced = Object.fromEntries(
      known
        .flatMap((spell) => {
          const cost = componentCost(spell.material);
          return cost ? [[spell.index, cost.spent ? `${cost.gp} (${cost.spent} spent)` : `${cost.gp}`]] : [];
        }),
    );
    expect(priced).toMatchObject({
      'chromatic-orb': '50',
      identify: '100',
      'find-familiar': '10 (10 spent)',
      'protection-from-evil-and-good': '25 (25 spent)',
      'warding-bond': '100',
      revivify: '300 (300 spent)',
      stoneskin: '100 (100 spent)',
      'greater-restoration': '100 (100 spent)',
      'raise-dead': '500 (500 spent)',
      'legend-lore': '450 (250 spent)',
      'circle-of-death': '500',
      'heroes-feast': '1000 (1000 spent)',
    });
    expect(priced).not.toHaveProperty('bless');
    // Every spell that names a price has one here.
    const named = known.filter((spell) => /\d\+ GP/.test(spell.material ?? '') && !/holy symbol/i.test(spell.material!));
    expect(named.map((spell) => spell.index).filter((index) => !(index in priced))).toEqual([]);
  });

  it('asks the purse for the worth of the components, and takes what the spell consumes', () => {
    const fallen = { ...hero('lira', 5), hp: 0, dead: true };
    const fight = (maren: Character) => arena([pc(maren), pc(fallen), monster('goblin-warrior', 'g1', 'far')]);
    expect(sheetOf(hero('maren', 5), content).spells.find((spell) => spell.index === 'revivify')!.components).toEqual({ gp: 300, spent: 300 });
    // A copper short: the spell is not offered, and the command says why.
    const short = fight(poor(hero('maren', 5), 299));
    expect(turnOptions(short, 'maren').spells.map((spell) => spell.spell)).not.toContain('revivify');
    expect(() => act(short, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([]))).toThrow(/Revivify needs Material components worth 300 GP, and Maren has 299 GP/);
    // With the diamond's worth in the purse the spell is cast, and the diamond is gone.
    const maren = poor(hero('maren', 5), 320);
    const able = fight(maren);
    expect(turnOptions(able, 'maren').spells.map((spell) => spell.spell)).toContain('revivify');
    const raised = act(able, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([]));
    expect(raised.encounter.combatants.lira).toMatchObject({ dead: false, hp: 1 });
    expect(applyCombatant(maren, raised.encounter.combatants.maren!).gp).toBe(20);
  });

  it('asks nothing of a magic item, of Divine Intervention or of a monster', () => {
    // A Cleric of level 10 with an empty purse still raises the dead through Divine Intervention.
    const maren = poor(hero('maren', 10));
    const fallen = { ...hero('lira', 5), hp: 0, dead: true };
    const enc = arena([pc(maren), pc(fallen), monster('goblin-warrior', 'g1', 'far')]);
    expect(() => act(enc, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'] }, d20s([]))).toThrow(/worth 300 GP/);
    const raised = act(enc, { type: 'cast', actorId: 'maren', spell: 'revivify', targets: ['lira'], divine: true }, d20s([]));
    expect(raised.encounter.combatants.lira).toMatchObject({ dead: false, hp: 1 });
    expect(raised.encounter.combatants.maren!.gp).toBe(0);
    // What an item casts is the item's own.
    for (const spell of sheetOf(hero('tavi-wands', 9), content).gearSpells!) expect(spell).not.toHaveProperty('components');
  });

  it('leaves in the purse what the spell does not consume', () => {
    // Chromatic Orb is cast with a diamond worth 50 GP, again and again.
    const kaan = poor(hero('kaan', 3), 50);
    const enc = arena([pc(kaan), monster('ogre', 'o1', 'far')]);
    const thrown = act(enc, { type: 'cast', actorId: 'kaan', spell: 'chromatic-orb', targets: ['o1'], choice: 'fire' }, d20s([15], 3));
    expect(applyCombatant(kaan, thrown.encounter.combatants.kaan!).gp).toBe(50);
    expect(() => act(arena([pc(poor(kaan, 49)), monster('ogre', 'o1', 'far')]), { type: 'cast', actorId: 'kaan', spell: 'chromatic-orb', targets: ['o1'], choice: 'fire' }, d20s([15], 3))).toThrow(/worth 50 GP/);
  });
});
