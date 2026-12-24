import { describe, expect, it } from 'vitest';
import { parseEffects } from './monster-specials.ts';
import { allMonsters, getMonster } from './monsters.ts';

/** What the stat block reader hands the engine, checked on blocks that each show one wording. */

const attack = (index: string, name: string) => getMonster(index).attacks.find((entry) => entry.name === name)!;
const action = (index: string, name: string) => getMonster(index).actions?.find((entry) => entry.name === name);

describe('what a hit adds', () => {
  it('reads a condition with the size it stops at', () => {
    expect(attack('winter-wolf', 'Bite').effects).toEqual([{ maxSize: 'large', conditions: [{ id: 'prone' }] }]);
  });

  it('reads a grapple with its escape DC', () => {
    expect(attack('chuul', 'Pincer').effects).toEqual([{ maxSize: 'large', conditions: [{ id: 'grappled', escapeDc: 14 }] }]);
    expect(attack('giant-crocodile', 'Bite').effects![0]!.conditions).toEqual([
      { id: 'grappled', escapeDc: 15 },
      { id: 'restrained', withGrapple: true },
    ]);
  });

  it('reads a save, who is spared, and how long the condition lasts', () => {
    expect(attack('ghoul', 'Claw').effects).toEqual([
      { notTypes: ['undead', 'elf'], save: { ability: 'con', dc: 10 }, conditions: [{ id: 'paralyzed', until: 'target-turn-end' }] },
    ]);
  });

  it('reads damage that only a charge, Advantage or a wound brings', () => {
    expect(attack('boar', 'Gore').effects![0]).toMatchObject({ charge: true, damage: [{ dice: '1d6', type: 'piercing' }] });
    expect(attack('goblin-warrior', 'Scimitar').conditional).toEqual([{ when: 'advantage', damage: { dice: '1d4', type: 'slashing' } }]);
    expect(attack('swarm-of-rats', 'Bites').conditional).toEqual([{ when: 'bloodied', damage: { dice: '1d4', type: 'piercing' }, replaces: true }]);
  });

  it('reads marks, pulls and drains', () => {
    expect(attack('magmin', 'Touch').effects).toEqual([{ marks: [{ id: 'burning' }] }]);
    expect(attack('merrow', 'Harpoon').effects![0]).toMatchObject({ move: 'pull', distance: 15 });
    // How far a push goes, with or without "up to"; a pull "into its space" goes all the way.
    expect(parseEffects('The target is pushed up to 10 feet straight away from the giant.')![0]).toMatchObject({ move: 'push', distance: 10 });
    expect(parseEffects('The target is pushed 5 feet straight away from the bulette.')![0]).toMatchObject({ move: 'push', distance: 5 });
    expect(parseEffects('The target is pulled into the shambling mound’s space.')![0]).toEqual({ move: 'pull' });
    expect(attack('specter', 'Life Drain').effects![0]).toMatchObject({ drain: true });
  });

  it('leaves a sentence it cannot play alone', () => {
    expect(parseEffects('The target is swallowed whole and vanishes into the gullet.')).toBeUndefined();
  });

  it('reads the curses the rules follow, and leaves any other curse to the Game Master', () => {
    expect(parseEffects('If the target is a creature, it is cursed. While cursed, the target can’t regain Hit Points, its Hit Point maximum doesn’t return to normal when finishing a Long Rest, and its Hit Point maximum decreases by 10 (3d6) every 24 hours that elapse. A creature dies and turns to dust if reduced to 0 Hit Points by this attack.')).toEqual([{ curse: 'mummy-rot' }]);
    expect(parseEffects('If the target is a Humanoid, it is subjected to the following effect. Constitution Saving Throw: DC 12. Failure: The target is cursed. If the cursed target drops to 0 Hit Points, it instead becomes a Werewolf under the GM’s control and has 10 Hit Points. Success: The target is immune to this werewolf’s curse for 24 hours.')).toEqual([
      { types: ['humanoid'], save: { ability: 'con', dc: 12 }, curse: 'lycanthropy' },
    ]);
    expect(parseEffects('If the target is a creature, it is cursed. While cursed, the target gains no benefit from finishing a Short or Long Rest.')).toEqual([{ curse: 'restless' }]);
    // A curse the rules do not follow stays the Game Master's to tell.
    expect(parseEffects('Failure: 13 (3d8) Psychic damage, and the target is cursed for 1 hour. Until the curse ends, the target has the Charmed and Poisoned conditions.')).toBeUndefined();
  });
});

describe('special actions', () => {
  it('reads a breath: save, area, damage, half on a success, Recharge', () => {
    expect(action('winter-wolf', 'Cold Breath')).toEqual({
      name: 'Cold Breath',
      time: 'action',
      save: { ability: 'con', dc: 12 },
      target: { max: 2, range: 'self', shape: { kind: 'cone', feet: 15 } },
      damage: [{ dice: '4d8', type: 'cold' }],
      onSuccess: 'half',
      recharge: 5,
    });
    expect(action('adult-red-dragon', 'Fire Breath')).toMatchObject({ target: { max: 6, range: 'self', shape: { kind: 'cone', feet: 60 } }, damage: [{ dice: '17d6', type: 'fire' }], recharge: 5 });
    // The shapes a battle map lays: a Line that starts from the dragon, a Sphere set down at a distance, an aura around the monster.
    expect(action('young-black-dragon', 'Acid Breath')).toMatchObject({ target: { shape: { kind: 'line', feet: 30, width: 5, own: true } } });
  });

  it('reads how an action sits in Multiattack', () => {
    expect(action('gladiator', 'Shield Bash')).toMatchObject({ multiattack: 'replaces', target: { max: 1, adjacent: true } });
    expect(action('chuul', 'Paralyzing Tentacles')).toMatchObject({
      multiattack: 'adds',
      target: { max: 1, needs: 'grappled' },
      effects: [{ conditions: [{ id: 'poisoned', repeat: true }, { id: 'paralyzed' }] }],
    });
  });

  it('reads auras, death bursts and once-a-fight gazes', () => {
    expect(action('azer-sentinel', 'Fire Aura')).toMatchObject({ time: 'turn-end', target: { adjacent: true }, damage: [{ dice: '1d10', type: 'fire' }] });
    expect(action('magmin', 'Death Burst')).toMatchObject({ time: 'death', save: { ability: 'dex', dc: 11 }, onSuccess: 'half' });
    expect(action('ghost', 'Horrific Visage')).toMatchObject({ perDay: 1, target: { notTypes: ['undead'] }, effects: [{ conditions: [{ id: 'frightened', until: 'source-turn-start' }] }] });
    expect(action('sea-hag', 'Death Glare')).toMatchObject({ dropsAtOrBelow: 20, target: { range: 30, needs: 'frightened' } });
  });

  it('reads the abilities that swallow a creature or turn it on its friends', () => {
    expect(action('ghost', 'Possession')).toMatchObject({ save: { ability: 'cha', dc: 13 }, target: { adjacent: true, types: ['humanoid'] }, effects: [{ dominates: { possession: true } }], recharge: 6 });
    expect(action('aboleth', 'Dominate Mind')).toMatchObject({ save: { ability: 'wis', dc: 16 }, target: { range: 30 }, effects: [{ dominates: { hurt: true } }], perDay: 2 });
    expect(action('purple-worm', 'Swallow')).toMatchObject({
      time: 'bonus',
      save: { ability: 'str', dc: 19 },
      target: { needs: 'grappled', maxSize: 'large' },
      effects: [{ swallow: { max: 3, damage: [{ dice: '5d6', type: 'acid' }], at: 'start', out: { damage: 30, dc: 21 } } }],
    });
    expect(action('giant-frog', 'Swallow')).toMatchObject({ time: 'action', target: { needs: 'grappled', maxSize: 'small' }, effects: [{ swallow: { max: 1, at: 'end', once: true, bars: 'Bite' } }] });
    expect(action('giant-frog', 'Swallow')).not.toHaveProperty('save');
    expect(action('kraken', 'Swallow')).toMatchObject({ damage: [{ dice: '3d8+10', type: 'piercing' }], effects: [{ maxSize: 'large', swallow: { max: 4, sighted: true } }] });
  });

  it('does not take on what the engine cannot play', () => {
    // A doppelganger's Shape-Shift changes what it looks like and none of its numbers: the Game Master tells it.
    expect(action('doppelganger', 'Shape-Shift')).toBeUndefined();
    expect(getMonster('doppelganger').notes!.some((note) => note.startsWith('Bonus Action: Shape-Shift'))).toBe(true);
  });
});

describe('traits', () => {
  it('reads the traits the engine plays', () => {
    expect(getMonster('winter-wolf').passives).toEqual({ packTactics: true });
    expect(getMonster('troll').passives).toEqual({ regeneration: { amount: 15, stoppedBy: ['acid', 'fire'] } });
    expect(getMonster('gladiator').passives).toEqual({ parry: { bonus: 3 } });
    expect(getMonster('adult-red-dragon').passives).toEqual({ legendaryResistance: 3 });
    expect(getMonster('zombie').passives).toEqual({ undeadFortitude: true });
    expect(getMonster('satyr').passives).toEqual({ magicResistance: true });
  });
});

describe('spells', () => {
  const spell = (index: string, name: string) => getMonster(index).spellcasting!.spells.find((entry) => entry.spell.index === name);

  it('reads the numbers, the level each spell is cast at and its count for the day', () => {
    const mage = getMonster('mage').spellcasting!;
    expect(mage).toMatchObject({ ability: 'int', dc: 14, attackBonus: 6 });
    expect(spell('mage', 'fireball')).toMatchObject({ level: 4, perDay: 2, spell: { name: 'Fireball', level: 3, ability: 'int', castingTime: 'action', rolls: ['save'] } });
    expect(spell('mage', 'mage-armor')).not.toHaveProperty('perDay');
    expect(spell('lich', 'fireball')).toMatchObject({ level: 5 });
  });

  it('reads the entries that cast one spell with a Bonus Action or as a Reaction, and the count they share', () => {
    expect(spell('mage', 'misty-step')).toMatchObject({ time: 'bonus', perDay: 3, pool: 'Misty Step' });
    expect(spell('mage', 'shield')).toMatchObject({ time: 'reaction', perDay: 3, pool: 'Protective Magic' });
    expect(spell('mage', 'counterspell')).toMatchObject({ time: 'reaction', perDay: 3, pool: 'Protective Magic' });
  });

  it('reads which spell Multiattack can work in', () => {
    expect(spell('adult-red-dragon', 'scorching-ray')).toMatchObject({ multiattack: 'replaces', level: 2 });
    expect(spell('adult-red-dragon', 'fireball')).not.toHaveProperty('multiattack');
    expect(spell('adult-brass-dragon', 'scorching-ray')).toMatchObject({ multiattack: 'replaces' });
    expect(spell('ancient-black-dragon', 'acid-arrow')).toMatchObject({ multiattack: 'replaces', level: 4, damages: true });
    // "... and it can use Spellcasting to cast Charm Monster": besides the attack, not in its place.
    expect(spell('dryad', 'charm-monster')).toMatchObject({ multiattack: 'adds' });
    expect(spell('dryad', 'charm-monster')).not.toHaveProperty('damages');
    // No spell named: any of them.
    expect(spell('oni', 'sleep')).toMatchObject({ multiattack: 'replaces' });
  });

  it('gives every caster sound numbers', () => {
    const casters = allMonsters().filter((monster) => monster.spellcasting);
    expect(casters.length).toBeGreaterThanOrEqual(60);
    for (const monster of casters) {
      const { dc, attackBonus, spells } = monster.spellcasting!;
      expect(dc, monster.index).toBeGreaterThanOrEqual(10);
      // The attack bonus is the save DC less 8, give or take what a stat block rounds.
      expect(Math.abs(attackBonus - (dc - 8)), monster.index).toBeLessThanOrEqual(1);
      for (const entry of spells) expect(entry.level, `${monster.index} ${entry.spell.index}`).toBeGreaterThanOrEqual(entry.spell.level);
    }
  });
});

describe('Legendary Actions', () => {
  const legendary = (index: string, name: string) => getMonster(index).legendary?.actions.find((entry) => entry.name === name);

  it('reads an attack, and whether the monster moves for it', () => {
    expect(getMonster('aboleth').legendary).toEqual({ uses: 3, actions: [{ name: 'Lash', attack: ['Tentacle'] }] });
    expect(legendary('adult-red-dragon', 'Pounce')).toEqual({ name: 'Pounce', attack: ['Rend'], moves: 'half' });
    expect(legendary('mummy-lord', 'Necrotic Strike')).toEqual({ name: 'Necrotic Strike', attack: ['Rotting Fist', 'Channel Negative Energy'] });
  });

  it('reads a spell, a saving throw and the use of another action', () => {
    expect(legendary('adult-red-dragon', 'Fiery Rays')).toEqual({ name: 'Fiery Rays', once: true, spell: 'scorching-ray' });
    expect(legendary('adult-black-dragon', 'Cloud of Insects')).toMatchObject({ once: true, special: { save: { ability: 'dex', dc: 17 }, target: { max: 1, range: 120 }, damage: [{ dice: '4d10', type: 'poison' }] } });
    expect(legendary('mummy-lord', 'Glare')).toEqual({ name: 'Glare', once: true, uses: 'Dreadful Glare' });
    // A vampire's Beguile comes with the spell and its numbers.
    expect(legendary('vampire-vampire', 'Beguile')).toMatchObject({ spell: 'command' });
    expect(getMonster('vampire-vampire').spellcasting!.spells.find((entry) => entry.spell.index === 'command')).toMatchObject({ time: 'legendary' });
  });

  it('leaves in the notes what the engine does not play', () => {
    expect(legendary('unicorn', 'Shimmering Shield')).toBeUndefined();
    const notes = getMonster('unicorn').notes ?? [];
    expect(notes.some((note) => note.startsWith('Legendary Action: Shimmering Shield'))).toBe(true);
    expect(notes.some((note) => note.startsWith('Legendary Action: Charging Horn'))).toBe(false);
  });
});

describe('every stat block', () => {
  const monsters = allMonsters();

  it('keeps out of the notes what the engine now plays', () => {
    for (const monster of monsters) {
      for (const special of monster.actions ?? []) {
        expect((monster.notes ?? []).filter((note) => note.includes(`: ${special.name}.`)), `${monster.index} ${special.name}`).toEqual([]);
      }
    }
  });

  it('gives every special action a name of its own, a target and sound numbers', () => {
    for (const monster of monsters) {
      const names = (monster.actions ?? []).map((special) => special.name);
      expect(new Set(names).size, monster.index).toBe(names.length);
      for (const special of monster.actions ?? []) {
        const label = `${monster.index} ${special.name}`;
        // (A Teleport and nothing else is for the monster itself.)
        if (!special.leap || special.damage) expect(special.target.max, label).toBeGreaterThan(0);
        if (special.recharge !== undefined) expect(special.recharge, label).toBeGreaterThanOrEqual(2);
        if (special.recharge !== undefined) expect(special.recharge, label).toBeLessThanOrEqual(6);
        if (special.save) expect(special.save.dc, label).toBeGreaterThanOrEqual(8);
        // An action that does nothing is not worth a turn.
        expect(Boolean(special.damage?.length || special.effects?.length || special.dropsAtOrBelow || special.leap), label).toBe(true);
        if (special.multiattack) expect(monster.multiattack, label).toBeDefined();
      }
    }
  });

  it('reads most of what the blocks hold', () => {
    const count = (pick: (monster: (typeof monsters)[number]) => number) => monsters.reduce((sum, monster) => sum + pick(monster), 0);
    expect(count((monster) => monster.attacks.filter((entry) => entry.effects).length)).toBeGreaterThanOrEqual(100);
    expect(count((monster) => monster.actions?.length ?? 0)).toBeGreaterThanOrEqual(120);
    expect(count((monster) => (monster.passives ? 1 : 0))).toBeGreaterThanOrEqual(100);
  });
});
