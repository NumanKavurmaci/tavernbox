import { REACTION_SPELLS, SPELLS, type CombatCommand, type Combatant, type Encounter } from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { act, arena, content, d20s, eventsOf, hero, monster, pc, turnOf, type Step } from './helpers.ts';

/**
 * The spells the engine casts as a Reaction (`REACTION_SPELLS` in
 * combat/core.ts): what they share is asked and paid in one place, so one
 * list of obstacles is tried against every one of them.
 */

interface Scene {
  spell: string;
  reactor: string;
  setting: 'autoShield' | 'autoHellishRebuke';
  fight(): Encounter;
  /** The blow that calls for the spell. */
  blow(enc: Encounter): Step;
}

const SCENES: Scene[] = [
  {
    // A Goblin's 14 hits Armor Class 12 and misses 17.
    spell: 'shield',
    reactor: 'tavi',
    setting: 'autoShield',
    fight: () => arena([monster('goblin-warrior', 'g1', 'near'), pc(hero('tavi'))]),
    blow: (enc) => act(enc, { type: 'attack', actorId: 'g1', targetId: 'tavi', weapon: 'Scimitar' }, d20s([10], 3)),
  },
  {
    // An Ogre's Greatclub for 2d8 + 4, and a Dexterity save of the Ogre if the rebuke comes.
    spell: 'hellish-rebuke',
    reactor: 'zehra',
    setting: 'autoHellishRebuke',
    fight: () => turnOf(arena([pc(hero('zehra', 5)), monster('ogre', 'o1', 'far'), monster('ogre', 'o2', 'near')]), 'o2'),
    blow: (enc) => act(enc, { type: 'attack', actorId: 'o2', targetId: 'zehra', weapon: 'Greatclub' } satisfies CombatCommand, d20s([15, 3], 4)),
  },
];

/** What keeps a creature from casting any spell as a Reaction. */
const OBSTACLES: Record<string, (c: Combatant, scene: Scene) => void> = {
  'its Reaction is spent': (c) => void (c.reactionUsed = true),
  'it can take no Reactions': (c) => void c.effects.push({ id: 'no-reactions', sourceId: 'someone' }),
  'it is raging': (c) => void c.effects.push({ id: 'rage', sourceId: c.id }),
  'it has no slot left': (c) => void (c.slots = c.slots!.map(() => 0)),
  'the player has switched the spell off': (c, scene) => void (c.settings = { ...c.settings!, [scene.setting]: false }),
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
      expect(['hit', 'damaged'], index).toContain(spell.when);
    }
  });
});
