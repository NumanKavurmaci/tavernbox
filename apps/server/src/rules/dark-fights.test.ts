import {
  autoTurn,
  concealedFrom,
  currentId,
  sees,
  seededRng,
  startEncounter,
  turnOptions,
  type Combatant,
  type Encounter,
  type Light,
  type Rng,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { combatView } from '../combat-view.ts';
import { ground, on, walkTo, who } from './board-helpers.ts';
import { ZONES, act, cast, code, content, custom, d20s, eventsOf, foe, hero, hit, knowing, monster, pc, turnOf, use, used } from './helpers.ts';

/**
 * Fights in the dark, played: who sees whom, and what follows from it for
 * attack rolls, spells, features, special actions, reactions and the enemies
 * the game plays. The rules of sight one by one are in sight.test.ts and
 * light.test.ts.
 */

const night = (combatants: Combatant[], light: Light = 'bright', seed = 1): Encounter =>
  startEncounter({ zones: ZONES, combatants, board: ground(), light }, seededRng(seed)).encounter;

const mid = (x: number, y: number) => ({ x: x + 0.5, y: y + 0.5 });
const blot = (enc: Encounter, casterId: string, x: number, y: number, slotLevel = 2, rng?: Rng): Encounter =>
  act(turnOf(enc, casterId), cast(casterId, 'darkness', { at: mid(x, y), slotLevel }), rng ?? []).encounter;
/** A Shadow Sorcerer at (1, 6); its Darkness lies over (9, 6), 15 feet around. */
const kaan = (level = 5) => on(pc(hero('kaan-shadow', level)), 1, 6);
const dark = (others: Combatant[], level = 5): Encounter => blot(night([kaan(level), ...others]), 'kaan-shadow', 9, 6);
const bandit = (id: string, x: number, y: number) => on(monster('bandit', id, 'near'), x, y);
const lira = (x: number, y: number) => on(pc(hero('lira', 5)), x, y);

type Eyes = 'plain' | 'darkvision' | 'blindsight' | 'truesight' | 'devil' | 'caster';
const EYES: readonly Eyes[] = ['plain', 'darkvision', 'blindsight', 'truesight', 'devil', 'caster'];
/** How far each pair of special eyes reaches. */
const REACH: Record<Eyes, number> = { plain: 0, darkvision: 60, blindsight: 10, truesight: 30, devil: 120, caster: 120 };

/** The rule, written down once more and apart from the engine: does a creature with these eyes see one so far away? */
function expected(eyes: Eyes, feet: number, light: Light, veiled: boolean): boolean {
  const reaches = feet <= REACH[eyes];
  if (veiled) return reaches && (eyes === 'blindsight' || eyes === 'truesight' || eyes === 'devil' || eyes === 'caster');
  return light !== 'dark' || (reaches && eyes !== 'plain');
}

describe('who sees whom in the dark', () => {
  const given = (c: Combatant, eyes: Eyes): Combatant => {
    const { senses: _, passives, ...rest } = c;
    return {
      ...rest,
      ...(passives ? { passives } : {}),
      ...(eyes === 'darkvision' ? { senses: { darkvision: 60 } } : {}),
      ...(eyes === 'blindsight' ? { senses: { blindsight: 10 } } : {}),
      ...(eyes === 'truesight' ? { senses: { truesight: 30 } } : {}),
      ...(eyes === 'devil' ? { senses: { darkvision: 120 }, passives: { ...passives, unimpeded: true } } : {}),
      ...(eyes === 'caster' ? { senses: { darkvision: 120 } } : {}),
    } as Combatant;
  };

  it('holds for every pair of eyes, distance, light and place of the Darkness, both ways, and so do the attack rolls', () => {
    let cases = 0;
    for (const light of ['bright', 'dim', 'dark'] as const) {
      // Beside the target, 25 feet and 40 feet away; the Darkness over neither, the target, the viewer.
      for (const x of [8, 4, 1]) {
        for (const over of ['nobody', 'target', 'viewer'] as const) {
          const start = night([on(pc(hero('kaan-shadow', 5)), x, 6), bandit('b', 9, 6)], light);
          for (const lamp of Object.values(start.combatants)) delete lamp.lamp;
          delete start.lights;
          const at = over === 'viewer' ? mid(x, 3) : mid(12, 6);
          const enc = over === 'nobody' ? turnOf(start, 'kaan-shadow') : act(turnOf(start, 'kaan-shadow'), cast('kaan-shadow', 'darkness', { at, slotLevel: 2 })).encounter;
          const inDark = (id: string) => (enc.hazards ?? []).some((hazard) => hazard.cells.some((cell) => cell.x === who(enc, id).at!.x && cell.y === who(enc, id).at!.y));
          const veiled = inDark('kaan-shadow') || inDark('b');
          expect(veiled, `${over} at ${x}`).toBe(over !== 'nobody');
          const feet = (9 - x) * 5;
          for (const mine of EYES) {
            for (const theirs of EYES) {
              // Only the one who cast the Darkness has the caster's eyes; other eyes stand in a sheet without the feature.
              if (theirs === 'caster') continue;
              const k = given(who(enc, 'kaan-shadow'), mine);
              if (mine !== 'caster') k.sheet = { ...k.sheet!, features: k.sheet!.features.filter((feature) => feature !== 'power-of-shadow') };
              const table: Encounter = { ...enc, combatants: { 'kaan-shadow': k, b: given(who(enc, 'b'), theirs) } };
              const [iSee, itSees] = [expected(mine, feet, light, veiled), expected(theirs, feet, light, veiled)];
              const label = `${mine} against ${theirs}, ${feet} ft, ${light}, Darkness over ${over}`;
              expect([sees(table, k, table.combatants.b!), sees(table, table.combatants.b!, k)], label).toEqual([iSee, itSees]);
              const ready: Encounter = { ...table, combatants: { ...table.combatants, 'kaan-shadow': { ...k, turn: { ...k.turn, actions: 1 } } } };
              const { roll } = eventsOf(act(ready, cast('kaan-shadow', 'fire-bolt', { targets: ['b'] }), d20s([12, 12, 12])).events, 'attack')[0]!;
              expect([roll.advantage.includes('unseen attacker'), roll.disadvantage.includes('unseen target')], label).toEqual([!itSees, !iSee]);
              cases += 1;
            }
          }
        }
      }
    }
    expect(cases).toBe(3 * 3 * 3 * 6 * 5);
  });

  it('is as it was once the Darkness ends with its Concentration', () => {
    const enc = dark([bandit('b', 9, 6), lira(1, 8)]);
    expect([sees(enc, who(enc, 'lira'), who(enc, 'b')), sees(enc, who(enc, 'b'), who(enc, 'lira'))]).toEqual([false, false]);
    const dropped = act(turnOf(enc, 'kaan-shadow'), { type: 'drop_concentration', actorId: 'kaan-shadow' }).encounter;
    expect(dropped.hazards ?? []).toEqual([]);
    expect([sees(dropped, who(dropped, 'lira'), who(dropped, 'b')), sees(dropped, who(dropped, 'b'), who(dropped, 'lira'))]).toEqual([true, true]);
  });

  it('changes with a step out of the Darkness, for the one that steps and for those that look on', () => {
    const enc = turnOf(dark([bandit('b', 9, 6), lira(1, 8)]), 'b');
    const out = act(enc, walkTo('b', 4, 6)).encounter;
    expect([sees(enc, who(enc, 'lira'), who(enc, 'b')), sees(out, who(out, 'lira'), who(out, 'b')), sees(out, who(out, 'b'), who(out, 'lira'))]).toEqual([false, true, true]);
    expect(combatView(out).combatants.find((one) => one.id === 'b')).not.toHaveProperty('unseen');
  });

  it('hides from the table where an enemy stands only while nobody of the party sees it', () => {
    const others = blot(night([on(pc(knowing(hero('zehra', 5), 'darkness')), 1, 6), bandit('b', 9, 6), lira(1, 8)]), 'zehra', 9, 6, 3);
    expect(combatView(others).combatants.find((one) => one.id === 'b')).toMatchObject({ unseen: true });
    const own = dark([bandit('b', 9, 6), lira(1, 8)]);
    expect(combatView(own).combatants.find((one) => one.id === 'b')).toHaveProperty('at');
  });
});

describe('what a creature in the dark can do', () => {
  const rollFrom = (enc: Encounter, by: string, target: string, weapon: string) => eventsOf(act(turnOf(enc, by), hit(by, target, weapon), d20s([2, 2, 2])).events, 'attack')[0]!.roll;

  it('attacks out of the Darkness and into it as a blind fight: neither better nor worse', () => {
    const enc = dark([bandit('b', 9, 6), lira(8, 6)]);
    expect(rollFrom(enc, 'b', 'lira', 'Scimitar')).toMatchObject({ mode: 'normal', advantage: ['unseen attacker'], disadvantage: ['unseen target'] });
    expect(rollFrom(enc, 'lira', 'b', 'greatsword')).toMatchObject({ mode: 'normal', advantage: ['unseen attacker'], disadvantage: ['unseen target'] });
  });

  it('gives a devil in the Darkness the better of everyone who does not see in it', () => {
    const enc = dark([on(monster('bearded-devil', 'd', 'near'), 9, 6), lira(8, 6)]);
    const attack = who(enc, 'd').attacks![0]!.name;
    expect(rollFrom(enc, 'd', 'lira', attack)).toMatchObject({ mode: 'advantage', disadvantage: [] });
    expect(rollFrom(enc, 'lira', 'd', 'greatsword')).toMatchObject({ mode: 'disadvantage', advantage: [] });
  });

  it('strikes at nobody it does not see leave (Opportunity Attack)', () => {
    // Lira in the Darkness walks away from the Bandit, and from a devil that sees her go.
    for (const [index, strikes] of [['bandit', 0], ['bearded-devil', 1]] as const) {
      const enc = turnOf(dark([on(monster(index, 'e', 'near'), 9, 6), lira(8, 6)]), 'lira');
      expect(eventsOf(act(enc, walkTo('lira', 4, 6), d20s([2, 2, 2])).events, 'attack'), index).toHaveLength(strikes);
    }
  });

  it('casts nothing at a target it has to see, and offers nothing of the kind', () => {
    const caster = on(foe(knowing(hero('maren', 5), 'hold-person')), 9, 6);
    const enc = turnOf(dark([caster, lira(4, 6)]), 'maren');
    expect(turnOptions(enc, 'maren').spells.find((spell) => spell.spell === 'hold-person')?.targets ?? []).not.toContain('lira');
    expect(code(() => act(enc, cast('maren', 'hold-person', { targets: ['lira'], slotLevel: 2 })))).toBe('unseen-target');
  });

  it('uses no feature on a creature it does not see, and is offered none', () => {
    const table = (veiled: boolean) => {
      const start = night([kaan(), on(pc(hero('maren', 5)), 5, 6), bandit('b', 9, 6)]);
      return turnOf(veiled ? blot(start, 'kaan-shadow', 9, 6) : start, 'maren');
    };
    const sparked = (enc: Encounter) => turnOptions(enc, 'maren').features.find((option) => option.feature === 'divine-spark')?.targets ?? [];
    expect(sparked(table(false))).toContain('b');
    expect(sparked(table(true))).not.toContain('b');
    expect(code(() => act(table(true), use('maren', 'divine-spark', { targets: ['b'] })))).toBe('unseen-target');
    // A blind Cleric still finds itself, and an area asks for no sight.
    expect(turnOptions(table(true), 'maren').features.map((option) => option.feature)).toContain('divine-spark');
  });
});

describe('what the dark takes from those that answer', () => {
  /** One that sees out of the Darkness: its attack has no Disadvantage of its own, so only sight keeps the answer back. */
  const seer = (): Combatant => ({ ...bandit('b', 9, 6), senses: { truesight: 120 } });

  it('Dodge is no help against an attacker the creature does not see', () => {
    const dodging = (veiled: boolean) => {
      const start = night([kaan(), lira(8, 6), bandit('b', 9, 6)]);
      const enc = act(turnOf(veiled ? blot(start, 'kaan-shadow', 9, 6) : start, 'lira'), { type: 'action', actorId: 'lira', action: 'dodge' }).encounter;
      return eventsOf(act(turnOf(enc, 'b'), hit('b', 'lira', 'Scimitar'), d20s([2, 2])).events, 'attack')[0]!.roll.disadvantage;
    };
    expect([dodging(false), dodging(true)]).toEqual([['Dodge'], ['unseen target']]);
  });

  it('Protection, Interception and Cutting Words need the attacker in sight', () => {
    const guards = [
      ['protection', () => pc(custom('aldric', 5, { build: { fightingStyle: 'protection' } }))],
      ['interception', () => pc(custom('aldric', 5, { build: { fightingStyle: 'interception' } }))],
      ['cutting-words', () => pc(hero('melis', 5))],
    ] as const;
    for (const [feature, guard] of guards) {
      const answered = (veiled: boolean) => {
        const friend = on(guard(), 5, 7);
        const start = night([kaan(), friend, lira(5, 6), seer()]);
        const enc = turnOf(veiled ? blot(start, 'kaan-shadow', 11, 6) : start, 'b');
        // The hit beats the Armor Class by as little as it can.
        const need = who(enc, 'lira').ac - who(enc, 'b').attacks!.find((entry) => entry.name === 'Light Crossbow')!.attackBonus;
        return used(act(enc, hit('b', 'lira', 'Light Crossbow'), d20s([need, need, need], 8))).includes(feature);
      };
      expect([answered(false), answered(true)], feature).toEqual([true, false]);
    }
  });

  it('Warding Flare and Hellish Rebuke need the attacker in sight', () => {
    const flared = (veiled: boolean) => {
      const start = night([kaan(), on(pc(hero('maren-light', 5)), 5, 8), lira(5, 6), seer()]);
      const enc = turnOf(veiled ? blot(start, 'kaan-shadow', 11, 6) : start, 'b');
      return used(act(enc, hit('b', 'lira', 'Light Crossbow'), d20s([2, 2, 2])));
    };
    expect([flared(false), flared(true)]).toEqual([['warding-flare'], []]);
    const rebuked = (veiled: boolean) => {
      const start = night([kaan(), on(pc(knowing(hero('zehra', 5), 'hellish-rebuke')), 5, 6), seer()]);
      const enc = turnOf(veiled ? blot(start, 'kaan-shadow', 11, 6) : start, 'b');
      return eventsOf(act(enc, hit('b', 'zehra', 'Light Crossbow'), d20s([19, 19, 2, 2, 2], 6)).events, 'spell').length;
    };
    expect([rebuked(false), rebuked(true)]).toEqual([1, 0]);
  });
});

describe('monsters in the dark', () => {
  it('reads which special actions need sight, and which way', () => {
    const sight = (index: string, action: string) => content.monster(index)!.actions!.find((entry) => entry.name === action)?.target.sight;
    expect([sight('mummy', 'Dreadful Glare'), sight('ghost', 'Horrific Visage'), sight('adult-red-dragon', 'Fire Breath')]).toEqual(['sees', 'seen', undefined]);
  });

  it('keeps the glare of a Mummy from whom it does not see, and the visage of a Ghost from whoever does not see it', () => {
    for (const [index, action] of [['mummy', 'Dreadful Glare'], ['ghost', 'Horrific Visage']] as const) {
      const start = night([kaan(), on(monster(index, 'm', 'near'), 9, 6), lira(5, 6)]);
      const glare = (enc: Encounter) => code(() => act(turnOf(enc, 'm'), { type: 'special', actorId: 'm', action, targets: ['lira'] }, d20s([10, 10, 10])));
      expect([glare(start), glare(blot(start, 'kaan-shadow', 9, 6))], index).toEqual(['no error', 'invalid-target']);
    }
  });

  it('still come out and fight when the Darkness is on them', () => {
    const enc = turnOf(dark([bandit('b', 9, 6), lira(4, 6)]), 'b');
    const turn = autoTurn(enc, seededRng(3));
    expect(eventsOf(turn.events, 'attack').length).toBeGreaterThan(0);
  });

  it('play whole fights to the end, every attack rolled as the two see each other', () => {
    const lineups = [['bandit', 'bandit', 'goblin-warrior'], ['bearded-devil', 'mummy'], ['ghost', 'bat'], ['mage', 'ogre'], ['priest', 'goblin-boss', 'spy']];
    let attacks = 0;
    let unseen = 0;
    for (const light of ['bright', 'dark'] as const) {
      lineups.forEach((enemies, lineup) => {
        for (const seed of [1, 2, 3]) {
          const rng = seededRng(100 * lineup + seed);
          const party = [kaan(7), on(pc(hero('lira', 7)), 2, 8), on(pc(hero('maren', 7)), 1, 4), on(pc(hero('suna-shadow', 7)), 3, 6)];
          let enc = blot(night([...party, ...enemies.map((index, n) => on(monster(index, `e${n}`, 'near'), 9 + n, 5 + n))], light, seed), 'kaan-shadow', 10, 6, 2, rng);
          for (let turns = 0; !enc.over && turns < 400; turns += 1) {
            const id = currentId(enc)!;
            const before = enc;
            const turn = autoTurn(enc, rng);
            enc = turn.encounter;
            // Where nobody moved and nothing else changed before it, the first attack of a turn is rolled by the sight there was.
            const first = turn.events.findIndex((event) => event.type === 'attack');
            const quiet = turn.events.slice(0, first).every((event) => event.type === 'turn_start');
            const attack = turn.events[first];
            if (attack?.type === 'attack' && quiet && attack.attackerId === id) {
              const [a, t] = [who(before, attack.attackerId), who(before, attack.targetId)];
              expect([attack.roll.advantage.includes('unseen attacker'), attack.roll.disadvantage.includes('unseen target')], `${light} ${enemies[0]} ${seed}: ${id}`).toEqual([concealedFrom(before, t, a), concealedFrom(before, a, t)]);
              attacks += 1;
              if (concealedFrom(before, t, a) || concealedFrom(before, a, t)) unseen += 1;
            }
          }
          expect(enc.over, `${light} ${enemies[0]} ${seed}`).toBeTruthy();
        }
      });
    }
    expect(attacks).toBeGreaterThan(100);
    expect(unseen).toBeGreaterThan(20);
  }, 60_000);
});
