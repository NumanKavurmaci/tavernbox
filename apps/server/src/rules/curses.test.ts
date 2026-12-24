import {
  CharacterError,
  applyCombatant,
  attune,
  characterView,
  equip,
  fixedRng,
  liftCurses,
  longRest,
  mend,
  partyAtRest,
  seededRng,
  shortRest,
  turnOfDay,
  wear,
  type Character,
  type Encounter,
} from '@dnd/rules-engine';
import { describe, expect, it } from 'vitest';
import { EventLog } from '../event-log.ts';
import { Game } from '../game.ts';
import { buildTurnPrompt } from '../gm/prompt.ts';
import { buildGmTools } from '../gm/tools.ts';
import { unsavedParty } from '../party-save.ts';
import { GameStore } from '../store.ts';
import { act, arena, cast, content, d20s, eventsOf, hero, hit, monster, noDice, pc, stand, turnOf, withMagic } from './helpers.ts';

/**
 * Curses: a cursed magic item that holds on to whoever is attuned to it, and
 * the curses a creature lays (Mummy Rot, lycanthropy), until Remove Curse or
 * the like lifts them.
 */

const refusal = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof CharacterError) return error.code;
    throw error;
  }
  return 'accepted';
};

describe('a cursed magic item', () => {
  const MAIL = { index: 'armor-of-vulnerability-piercing', base: 'chain-mail', count: 1 };
  const KEY = 'armor-of-vulnerability-piercing:chain-mail';
  const bagged = (character: Character) => characterView(character, content).inventory.find((item) => item.key === KEY)!;
  const cursedLira = (): Character => withMagic(hero('lira', 5), [MAIL]);

  it('shows nothing of its curse before the bond, and gives what it gives after it', () => {
    const lira = hero('lira', 5);
    lira.inventory.push({ ...MAIL });
    expect(bagged(lira).magic).toMatchObject({ attunement: 'open', active: false });
    expect(bagged(lira).magic!.cursed).toBeUndefined();
    expect(JSON.stringify(bagged(lira).magic)).not.toMatch(/ulnerab|curse/i);
    const bound = cursedLira();
    expect(bagged(bound).magic).toMatchObject({ attunement: 'attuned', active: true, cursed: true });
    // Resistance to the one, Vulnerability to the other two.
    const body = pc(bound);
    expect(body.resistances).toContain('piercing');
    expect(body.vulnerabilities).toEqual(['bludgeoning', 'slashing']);
    expect(body.cursedBonds).toEqual([{ key: KEY, name: bagged(bound).name }]);
  });

  it('does not come off and its bond does not end', () => {
    const lira = cursedLira();
    expect(refusal(() => attune(lira, KEY, false, content))).toBe('cursed');
    expect(refusal(() => wear(lira, KEY, false, content))).toBe('cursed');
    expect(refusal(() => equip(lira, { armor: null }, content))).toBe('cursed');
    // Other armor does not go on over it either.
    lira.inventory.push({ index: 'leather-armor', count: 1 });
    expect(refusal(() => equip(lira, { armor: 'leather-armor' }, content))).toBe('cursed');
    expect(lira.equipped.armor).toBe(KEY);
    expect(lira.attuned).toEqual([KEY]);
  });

  it('lets go once Remove Curse breaks the bond: the item stays cursed, and its bearer is free of it', () => {
    const lira = cursedLira();
    const maren = hero('maren-calm', 5);
    const free = partyAtRest([maren, lira], content);
    const spell = act(free, cast('maren-calm', 'remove-curse', { slotLevel: 3, targets: ['lira'] }));
    expect(eventsOf(spell.events, 'uncurse')).toEqual([{ type: 'uncurse', combatantId: 'lira', lifted: [bagged(lira).name] }]);
    const after = applyCombatant(lira, spell.encounter.combatants.lira!);
    expect(after.attuned).toBeUndefined();
    expect(bagged(after).magic).toMatchObject({ attunement: 'open', active: false });
    expect(pc(after).vulnerabilities).toEqual([]);
    expect(refusal(() => equip(after, { armor: null }, content))).toBe('accepted');
    // With nothing left to lift, the spell has nobody to be cast on.
    expect(partyAtRest([maren, after], content).combatants.lira!.cursedBonds).toBeUndefined();
    // The story can lift it as well.
    expect(liftCurses(cursedLira(), content)).toEqual([bagged(lira).name]);
  });
});

describe('the curses of monsters', () => {
  /** A Mummy next to Doran, the Mummy to act; Maren stands by. */
  const tomb = (): Encounter => {
    const enc = arena([monster('mummy', 'm1', 'near'), pc(hero('doran', 5)), pc(hero('maren', 5))]);
    stand(enc, 'm1', 4, 6);
    return enc;
  };

  it('lays Mummy Rot with the Rotting Fist: no Hit Points come back, in the fight or after it', () => {
    const blow = act(tomb(), hit('m1', 'doran', 'Rotting Fist'), d20s([18]));
    expect(eventsOf(blow.events, 'curse')).toEqual([{ type: 'curse', combatantId: 'doran', curse: 'mummy-rot', source: 'Mummy' }]);
    // A second hit lays nothing new.
    const again = act(turnOf(turnOf(blow.encounter, 'doran'), 'm1'), hit('m1', 'doran', 'Rotting Fist'), d20s([18]));
    expect(eventsOf(again.events, 'curse')).toEqual([]);
    const hurt = blow.encounter.combatants.doran!.hp;
    const cure = act(turnOf(blow.encounter, 'maren'), cast('maren', 'cure-wounds', { slotLevel: 1, targets: ['doran'] }), d20s([], 4));
    expect(cure.encounter.combatants.doran!.hp).toBe(hurt);

    const doran = applyCombatant(hero('doran', 5), cure.encounter.combatants.doran!);
    expect(doran.curses).toEqual([{ id: 'mummy-rot', source: 'Mummy' }]);
    expect(characterView(doran, content).curses).toEqual([{ id: 'mummy-rot', source: 'Mummy', name: 'Mummy Rot' }]);
    expect(mend(doran, content, 10).healed).toBe(0);
    const short = shortRest(doran, content, fixedRng([6]), { hitDice: 1 });
    expect(short).toMatchObject({ hitDiceRolls: [], hpRegained: 0, cursed: 'Mummy Rot' });
    const long = longRest(doran, content, noDice);
    expect(long).toMatchObject({ hpRegained: 0, cursed: 'Mummy Rot' });
    expect(long.character.hp).toBe(doran.hp);
  });

  it('takes 3d6 off the Hit Point maximum as each day turns, until the curse is lifted', () => {
    const whole = hero('doran', 5);
    const hpMax = characterView(whole, content).hpMax;
    const doran: Character = { ...whole, curses: [{ id: 'mummy-rot', source: 'Mummy' }] };
    const day = turnOfDay(doran, content, fixedRng([2, 3, 4]));
    expect(day.wasted).toEqual({ curse: 'Mummy Rot', lost: 9, hpMax: hpMax - 9 });
    expect(day.character.curses).toEqual([{ id: 'mummy-rot', source: 'Mummy', lost: 9 }]);
    expect(day.character.hp).toBe(hpMax - 9);
    expect(characterView(day.character, content).hpMax).toBe(hpMax - 9);
    expect(pc(day.character).hpMax).toBe(hpMax - 9);
    const next = turnOfDay(day.character, content, fixedRng([6, 6, 6]));
    expect(next.character.hp).toBe(hpMax - 27);
    // Remove Curse, cast by Maren at rest.
    const free = partyAtRest([hero('maren-calm', 5), next.character], content);
    const spell = act(free, cast('maren-calm', 'remove-curse', { slotLevel: 3, targets: ['doran'] }));
    expect(eventsOf(spell.events, 'uncurse')).toEqual([{ type: 'uncurse', combatantId: 'doran', lifted: ['Mummy Rot'] }]);
    const cured = applyCombatant(next.character, spell.encounter.combatants.doran!);
    expect(cured.curses).toBeUndefined();
    // The maximum is whole again, and the next Long Rest fills it.
    expect(characterView(cured, content).hpMax).toBe(hpMax);
    expect(longRest(cured, content, noDice).character.hp).toBe(hpMax);
  });

  it('lays lycanthropy with a failed save against the bite, and none with a save that is made', () => {
    const den = (): Encounter => {
      const enc = arena([monster('werewolf-hybrid', 'w1', 'near'), pc(hero('doran', 5))]);
      stand(enc, 'w1', 4, 6);
      return enc;
    };
    // The bite hits on an 18; the save is the second d20.
    const bitten = act(den(), hit('w1', 'doran', 'Bite'), d20s([18, 2]));
    expect(eventsOf(bitten.events, 'curse')).toEqual([{ type: 'curse', combatantId: 'doran', curse: 'lycanthropy', source: 'Werewolf, Hybrid Form' }]);
    expect(eventsOf(act(den(), hit('w1', 'doran', 'Bite'), d20s([18, 19])).events, 'curse')).toEqual([]);
    // It heals as ever: the curse waits for the day it drops.
    const doran = applyCombatant(hero('doran', 5), bitten.encounter.combatants.doran!);
    expect(mend(doran, content, 5).healed).toBeGreaterThan(0);
  });

  it('gives nothing for a rest to one under the Cursed Touch', () => {
    const tired: Character = { ...hero('maren', 5), hp: 5, slotsUsed: [2], curses: [{ id: 'restless', source: 'Rakshasa' }] };
    for (const rest of [shortRest(tired, content, fixedRng([6]), { hitDice: 1 }), longRest(tired, content, noDice)]) {
      expect(rest).toMatchObject({ hpRegained: 0, slotsRecovered: [], cursed: 'Cursed Touch' });
      expect(rest.character).toEqual(tired);
    }
  });
});

describe('curses at the table', () => {
  function table() {
    const save = unsavedParty();
    const game = new Game({ log: new EventLog(save), rng: seededRng(5), store: new GameStore(save), seedParty: true, language: 'en' });
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await buildGmTools(game).find((entry) => entry.name === name)!.handler(args as never, {} as never);
      return { text: (result.content[0] as { text: string }).text, failed: result.isError === true };
    };
    const inner = game as unknown as { put(character: Character): void };
    return { game, call, inner };
  }

  it('tells the Game Master what curses a character, and lets the story lift it', async () => {
    const { game, call, inner } = table();
    inner.put({ ...game.character('doran'), hp: 3, curses: [{ id: 'mummy-rot', source: 'Mummy' }, { id: 'lycanthropy', source: 'Werewolf' }] });
    const now = buildTurnPrompt([], game).now;
    expect(now).toMatch(/- Doran: 3\/\d+ Hit Points; cursed with Mummy Rot by Mummy; cursed with Lycanthropy by Werewolf \(if it drops to 0 Hit Points it becomes a lycanthrope/);
    // The heal tool says why nothing comes back.
    const healed = await call('heal', { character: 'doran', amount: 5, reason: 'a herb' });
    expect(healed).toMatchObject({ failed: true });
    expect(healed.text).toMatch(/regains no Hit Points while cursed \(Mummy Rot, Lycanthropy\)/);
    const lifted = await call('end_condition', { character: 'doran', condition: 'curse', reason: 'the abbot of the hill shrine' });
    expect(lifted).toEqual({ text: 'The curse on Doran is lifted: Mummy Rot, Lycanthropy. (the abbot of the hill shrine)', failed: false });
    expect(game.character('doran').curses).toBeUndefined();
    expect((await call('end_condition', { character: 'doran', condition: 'curse' })).text).toMatch(/bears no curse and is bound to no cursed item/);
    expect((await call('heal', { character: 'doran', amount: 5, reason: 'a herb' })).failed).toBe(false);
  });
});
