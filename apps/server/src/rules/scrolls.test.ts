import {
  addItems,
  applyCombatant,
  characterCombatant,
  characterView,
  copyingScroll,
  copyScroll,
  deriveSheet,
  itemTitle,
  scrollOf,
  turnOptions,
  validateBuild,
  type Character,
  type Encounter,
  type InventoryItem,
} from '@dnd/rules-engine';
import { allSpells } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { act, arena, cast, code, content, d20s, eventsOf, hero, monster, saveOf, turnOf, type HeroId } from './helpers.ts';

/**
 * Spell Scrolls: a scroll in a bag names its spell ("spell-scroll:fireball"),
 * is read by whoever has that spell on their class's list, and a Wizard
 * copies it into the spellbook.
 */

const scroll = (spell: string, count = 1): InventoryItem => ({ index: 'spell-scroll', base: spell, count });
const carrying = (id: HeroId, level: number, ...items: InventoryItem[]): Character => {
  const character = hero(id, level);
  addItems(character.inventory, items);
  return character;
};
const bagged = (character: Character, key: string) => characterView(character, content).inventory.find((item) => item.key === key)!;
const facing = (character: Character) => turnOf(arena([characterCombatant(character, content, 'near'), monster('ogre', 'o1', 'near')]), character.id);
const fromItems = (character: Character) => turnOptions(facing(character), character.id).itemSpells ?? [];
const FIREBALL = 'spell-scroll:fireball';
const nextTurn = (enc: Encounter, id: string): Encounter => turnOf(act(enc, { type: 'end_turn', actorId: id }).encounter, id);
const refused = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    return (error as { code: string }).code;
  }
  return 'allowed';
};

describe('what a Spell Scroll is', () => {
  it('takes its name, rarity, save DC and attack bonus from the spell written on it', () => {
    expect(scrollOf(scroll('fire-bolt'), content)).toMatchObject({ name: 'Fire Bolt', level: 0, rarity: 'common', dc: 13, attack: 5 });
    expect(scrollOf(scroll('magic-missile'), content)).toMatchObject({ level: 1, rarity: 'common', dc: 13, attack: 5 });
    expect(scrollOf(scroll('scorching-ray'), content)).toMatchObject({ level: 2, rarity: 'uncommon', dc: 13, attack: 5 });
    expect(scrollOf(scroll('fireball'), content)).toMatchObject({ level: 3, rarity: 'uncommon', dc: 15, attack: 7 });
    expect(scrollOf(scroll('cone-of-cold'), content)).toMatchObject({ level: 5, rarity: 'rare', dc: 17, attack: 9 });
    expect(scrollOf(scroll('finger-of-death'), content)).toMatchObject({ level: 7, rarity: 'very-rare', dc: 18, attack: 10 });
    expect(scrollOf(scroll('wish'), content)).toMatchObject({ level: 9, rarity: 'legendary', dc: 19, attack: 11 });
    expect(scrollOf(scroll('fireball'), content)!.classes).toEqual(expect.arrayContaining(['sorcerer', 'wizard']));
    // A scroll that names no spell, or no real one, is no scroll; nor is any other item.
    expect(scrollOf({ index: 'spell-scroll' }, content)).toBeUndefined();
    expect(scrollOf(scroll('no-such-spell'), content)).toBeUndefined();
    expect(scrollOf({ index: 'wand-of-fireballs' }, content)).toBeUndefined();
    expect(itemTitle(scroll('fireball'), content)).toBe('Spell Scroll (Fireball)');
  });

  it('shows in the bag with its spell, who reads it, and for a Wizard what copying takes', () => {
    const tavi = carrying('tavi', 5, scroll('fireball'), scroll('cure-wounds'), scroll('cone-of-cold'), scroll('fire-bolt'));
    expect(bagged(tavi, FIREBALL)).toMatchObject({ name: 'Spell Scroll (Fireball)', magic: { rarity: 'uncommon', scroll: { spell: 'fireball', level: 3, dc: 15, attack: 7, reads: true } } });
    expect(bagged(tavi, FIREBALL).magic!.scroll!.check).toBeUndefined();
    // Not a Wizard spell: neither read nor copied.
    expect(bagged(tavi, 'spell-scroll:cure-wounds').magic!.scroll).toEqual({ spell: 'cure-wounds', level: 1, dc: 13, attack: 5, reads: false });
    // Above the slots of a level 5 Wizard: a check to read it, and no copying yet.
    expect(bagged(tavi, 'spell-scroll:cone-of-cold').magic!.scroll).toMatchObject({ reads: true, check: 15, copy: { gp: 250, hours: 10, dc: 15, bar: 'level' } });
    // A cantrip is read, and is no spellbook spell.
    expect(bagged(tavi, 'spell-scroll:fire-bolt').magic!.scroll).toMatchObject({ reads: true });
    expect(bagged(tavi, 'spell-scroll:fire-bolt').magic!.scroll!.copy).toBeUndefined();
    // A Fighter reads none; a Cleric reads its own list.
    expect(bagged(carrying('lira', 5, scroll('fireball')), FIREBALL).magic!.scroll).toMatchObject({ reads: false });
    const maren = carrying('maren', 5, scroll('cure-wounds'), scroll('fireball'));
    expect(bagged(maren, 'spell-scroll:cure-wounds').magic!.scroll).toEqual({ spell: 'cure-wounds', level: 1, dc: 13, attack: 5, reads: true });
    expect(bagged(maren, FIREBALL).magic!.scroll!.reads).toBe(false);
  });
});

describe('reading a Spell Scroll', () => {
  it('casts the spell at the scroll\'s own DC without a spell slot, and the scroll is gone', () => {
    const tavi = carrying('tavi', 5, scroll('fireball', 2));
    const enc = facing(tavi);
    const slots = [...enc.combatants.tavi!.slots!];
    expect(fromItems(tavi)).toEqual([expect.objectContaining({ spell: 'fireball', slotLevels: [], from: expect.objectContaining({ key: FIREBALL, name: 'Spell Scroll (Fireball)', level: 3, scroll: { left: 2 } }) })]);
    const first = act(enc, cast('tavi', 'fireball', { from: FIREBALL, targets: ['o1'] }), d20s([3], 2));
    expect(saveOf(first).dc).toBe(15);
    expect(eventsOf(first.events, 'damage')[0]!.parts[0]!.dice).toBe('8d6');
    expect(first.encounter.combatants.tavi!.slots).toEqual(slots);
    // A scroll is not cast at a higher level.
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: FIREBALL, slotLevel: 4, targets: ['o1'] })))).toBe('invalid-level');
    // One is left for the next turn, and after it none.
    const again = nextTurn(first.encounter, 'tavi');
    expect(turnOptions(again, 'tavi').itemSpells![0]!.from!.scroll).toEqual({ left: 1 });
    const second = act(again, cast('tavi', 'fireball', { from: FIREBALL, targets: ['o1'] }), d20s([3], 2));
    const spent = nextTurn(second.encounter, 'tavi');
    expect(code(() => act(spent, cast('tavi', 'fireball', { from: FIREBALL, targets: ['o1'] })))).toBe('no-scroll');
    // After the fight the bag has what was not read.
    expect(applyCombatant(tavi, first.encounter.combatants.tavi!).inventory.find((item) => item.base === 'fireball')).toMatchObject({ count: 1 });
    expect(applyCombatant(tavi, second.encounter.combatants.tavi!).inventory.find((item) => item.base === 'fireball')).toBeUndefined();
  });

  it('is for those with the spell on their class\'s list only', () => {
    expect(fromItems(carrying('lira', 5, scroll('fireball')))).toEqual([]);
    expect(fromItems(carrying('maren', 5, scroll('fireball')))).toEqual([]);
    const maren = carrying('maren', 5, scroll('fireball'));
    expect(code(() => act(facing(maren), cast('maren', 'fireball', { from: FIREBALL, targets: ['o1'] })))).toBe('unknown-spell');
    expect(fromItems(carrying('maren', 5, scroll('guiding-bolt'))).map((entry) => entry.spell)).toEqual(['guiding-bolt']);
  });

  it('asks for a check when the spell is above what the reader casts: failed, the scroll is lost and nothing happens', () => {
    const tavi = carrying('tavi', 5, scroll('hold-monster', 2));
    expect(fromItems(tavi)[0]!.from!.scroll).toEqual({ left: 2, check: 15 });
    // Intelligence 17 or so: a 2 fails DC 15.
    const failed = act(facing(tavi), cast('tavi', 'hold-monster', { from: 'spell-scroll:hold-monster', targets: ['o1'] }), d20s([2], 2));
    expect(eventsOf(failed.events, 'scroll')).toEqual([{ type: 'scroll', combatantId: 'tavi', item: 'Spell Scroll (Hold Monster)', spell: 'Hold Monster', lost: true }]);
    expect(eventsOf(failed.events, 'damage')).toEqual([]);
    expect(failed.encounter.combatants.tavi!.turn.actionTaken).toBe(true);
    expect(applyCombatant(tavi, failed.encounter.combatants.tavi!).inventory.find((item) => item.base === 'hold-monster')).toMatchObject({ count: 1 });
    // A 19 holds the words, and the spell goes off at the scroll's DC.
    const held = act(facing(tavi), cast('tavi', 'hold-monster', { from: 'spell-scroll:hold-monster', targets: ['o1'] }), d20s([19, 3], 2));
    expect(eventsOf(held.events, 'scroll')).toEqual([]);
    expect(saveOf(held).dc).toBe(17);
  });

  it('lets a Thief with Use Magic Device read any scroll', () => {
    const before = carrying('doran', 12, scroll('fireball'));
    expect(fromItems(before)).toEqual([]);
    const doran = carrying('doran', 13, scroll('fireball'), scroll('magic-missile'));
    const spells = fromItems(doran);
    expect(spells.map((entry) => entry.spell).sort()).toEqual(['fireball', 'magic-missile']);
    // A cantrip or level 1 spell is read outright; a higher one takes an Intelligence (Arcana) check.
    expect(spells.find((entry) => entry.spell === 'magic-missile')!.from!.scroll).toEqual({ left: 1 });
    expect(spells.find((entry) => entry.spell === 'fireball')!.from!.scroll).toEqual({ left: 1, check: 13 });
  });
});

describe('copying a Spell Scroll into a spellbook', () => {
  const NEW = (character: Character, level: number): string => {
    const book = new Set(character.build.spellbook);
    const sheet = deriveSheet(character.build, content);
    return sheet.spellbook.length > 0 ? allSpells().find((spell) => spell.level === level && spell.classes.includes('wizard') && !book.has(spell.index))!.index : '';
  };

  it('costs 50 GP and two hours for each level of the spell, and adds it to what the Wizard prepares from', () => {
    const base = hero('tavi', 5);
    const spell = NEW(base, 2);
    const tavi = carrying('tavi', 5, scroll(spell, 2));
    tavi.gp = 150;
    const key = `spell-scroll:${spell}`;
    expect(copyingScroll(tavi, content, key)).toMatchObject({ gp: 100, minutes: 240, dc: 12 });
    const copied = copyScroll(tavi, content, key, true);
    expect(copied.gp).toBe(50);
    expect(copied.build.copiedSpells).toEqual([spell]);
    expect(copied.inventory.find((item) => item.base === spell)).toMatchObject({ count: 1 });
    expect(deriveSheet(copied.build, content).spellbook).toContain(spell);
    expect(validateBuild(copied.build, content)).toEqual([]);
    // It is prepared like any other spell of the book.
    const prepared = { ...copied.build, preparedSpells: [spell, ...copied.build.preparedSpells!.slice(1)] };
    expect(validateBuild(prepared, content)).toEqual([]);
    expect(validateBuild({ ...tavi.build, preparedSpells: prepared.preparedSpells }, content).map((issue) => issue.code)).not.toEqual([]);
    // The second scroll of the same spell is no use to the book any more.
    expect(refused(() => copyingScroll(copied, content, key))).toBe('spell-known');
    expect(bagged(copied, key).magic!.scroll!.copy).toMatchObject({ bar: 'known' });
  });

  it('spends the scroll and the gold on a failed check too, and writes nothing', () => {
    const spell = NEW(hero('tavi', 5), 1);
    const tavi = carrying('tavi', 5, scroll(spell));
    tavi.gp = 60;
    const failed = copyScroll(tavi, content, `spell-scroll:${spell}`, false);
    expect(failed.gp).toBe(10);
    expect(failed.build.copiedSpells ?? []).toEqual([]);
    expect(failed.inventory.find((item) => item.base === spell)).toBeUndefined();
  });

  it('is refused to others than Wizards, for spells not a Wizard\'s, above its slots, or without the gold', () => {
    const maren = carrying('maren', 5, scroll('cure-wounds'));
    maren.gp = 500;
    expect(refused(() => copyingScroll(maren, content, 'spell-scroll:cure-wounds'))).toBe('no-spellbook');
    const tavi = carrying('tavi', 5, scroll('cure-wounds'), scroll('cone-of-cold'), scroll('fire-bolt'), scroll(NEW(hero('tavi', 5), 3)));
    tavi.gp = 500;
    expect(refused(() => copyingScroll(tavi, content, 'spell-scroll:cure-wounds'))).toBe('no-spellbook');
    expect(refused(() => copyingScroll(tavi, content, 'spell-scroll:fire-bolt'))).toBe('no-spellbook');
    expect(refused(() => copyingScroll(tavi, content, 'spell-scroll:cone-of-cold'))).toBe('spell-level');
    expect(refused(() => copyingScroll(tavi, content, 'spell-scroll:haste-not-here'))).toBe('unknown-item');
    expect(refused(() => copyingScroll(tavi, content, 'wand-of-fireballs'))).toBe('unknown-item');
    tavi.gp = 149;
    expect(refused(() => copyingScroll(tavi, content, `spell-scroll:${NEW(hero('tavi', 5), 3)}`))).toBe('no-gold');
    expect(bagged(tavi, `spell-scroll:${NEW(hero('tavi', 5), 3)}`).magic!.scroll!.copy).toEqual({ gp: 150, hours: 6, dc: 13, bar: 'gold' });
  });

  it('keeps a build honest: a copied spell is a Wizard spell of a Wizard, and is not in the book twice', () => {
    const tavi = hero('tavi', 5);
    const codes = (copiedSpells: string[]) => validateBuild({ ...tavi.build, copiedSpells }, content).map((issue) => issue.code);
    expect(codes([NEW(tavi, 2)])).toEqual([]);
    expect(codes(['cure-wounds'])).toContain('copied-spells');
    expect(codes([tavi.build.spellbook![0]!])).toContain('spellbook-copied');
    expect(validateBuild({ ...hero('maren', 5).build, copiedSpells: ['magic-missile'] }, content).map((issue) => issue.code)).toContain('copied-spells');
  });
});
