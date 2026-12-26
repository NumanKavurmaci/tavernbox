import {
  addItems,
  armorOf,
  attune,
  characterCheck,
  characterCombatant,
  characterSave,
  characterView,
  changedScores,
  dropUnowned,
  edgesFor,
  equip,
  fixedRng,
  gearModifiers,
  hitPointMaximum,
  itemKey,
  itemRef,
  longRest,
  partyAtRest,
  passUses,
  settleGear,
  sheetOf,
  shortRest,
  turnOptions,
  wear,
  asCarried,
  heldApart,
  itemTitle,
  weaponOf,
  withUsesOutside,
  applyCombatant,
  type Character,
  type CombatCommand,
  type Decisions,
  type Encounter,
  type InventoryItem,
  type RollRequest,
} from '@dnd/rules-engine';
import { loadSrd } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { field, hill, on, terrain, walkTo } from './board-helpers.ts';
import { act, arena, cast, code, content, d20s, eventsOf, foe, hero, hit, monster, parts, saveOf, turnOf, use, withMagic, type HeroId } from './helpers.ts';

/**
 * Magic items: how a bag entry becomes a weapon or a piece of armor
 * (`weaponOf`, `armorOf` in gear.ts), what a character has on and is attuned
 * to (`wear`, `attune`), and how what an item gives reaches the character's
 * numbers (`gearModifiers`).
 */

const SWORD: InventoryItem = { index: 'weapon-1', base: 'longsword', count: 1 };
const MAIL: InventoryItem = { index: 'armor-1', base: 'chain-mail', count: 1 };
const one = (index: string): InventoryItem => ({ index, count: 1 });
const carrying = (id: HeroId, level: number, ...items: InventoryItem[]): Character => {
  const character = hero(id, level);
  addItems(character.inventory, items);
  return character;
};
const bagged = (character: Character, key: string) => characterView(character, content).inventory.find((item) => item.key === key)!;
/** A hero with these items working: worn where they are worn, bound where they bind. */
const holding = (id: HeroId, level: number, ...indexes: string[]): Character => withMagic(hero(id, level), indexes.map(one));

describe('a bag entry as a weapon or a piece of armor', () => {
  it('is the plain piece itself, and nothing else changes for it', () => {
    expect(weaponOf({ index: 'longsword' }, content)).toEqual(content.weapon('longsword'));
    expect(armorOf('chain-mail', content)).toEqual(content.armor('chain-mail'));
    expect(weaponOf({ index: 'chain-mail' }, content)).toBeUndefined();
    expect(armorOf({ index: 'longsword' }, content)).toBeUndefined();
    // Without a table of magic items the engine reads a bag as it always did.
    expect(weaponOf({ index: 'longsword' }, { ...content, magicItem: undefined })).toEqual(content.weapon('longsword'));
  });

  it('is the piece a magic item is made from, under the key and the name of the magic item', () => {
    const longsword = content.weapon('longsword')!;
    expect(weaponOf(SWORD, content)).toEqual({ ...longsword, index: 'weapon-1:longsword', name: 'Longsword +1', base: 'longsword', magic: { bonus: 1 } });
    expect(weaponOf({ index: 'flame-tongue', base: 'greatsword' }, content)).toMatchObject({ index: 'flame-tongue:greatsword', name: 'Flame Tongue (Greatsword)', damageDice: '2d6' });
    expect(weaponOf({ index: 'trident-of-fish-command' }, content)).toMatchObject({ index: 'trident-of-fish-command', name: 'Trident of Fish Command', base: 'trident' });
    expect(armorOf(MAIL, content)).toEqual({ ...content.armor('chain-mail')!, index: 'armor-1:chain-mail', name: 'Chain Mail +1', base: 'chain-mail' });
    expect(armorOf('shield-1', content)).toMatchObject({ index: 'shield-1', name: 'Shield +1', category: 'shield', base: 'shield' });
    // The key is the whole name of the thing: it reads back into the entry.
    expect(itemRef(itemKey(SWORD))).toEqual({ index: 'weapon-1', base: 'longsword' });
    expect(itemRef('longsword')).toEqual({ index: 'longsword' });
  });

  it('is nothing when the entry does not say what it is made from, or says something that cannot be', () => {
    expect(weaponOf({ index: 'weapon-1' }, content)).toBeUndefined();
    expect(weaponOf({ index: 'weapon-1', base: 'chain-mail' }, content)).toBeUndefined();
    // A Flame Tongue is a Melee weapon.
    expect(weaponOf({ index: 'flame-tongue', base: 'longbow' }, content)).toBeUndefined();
    expect(armorOf({ index: 'armor-1', base: 'longsword' }, content)).toBeUndefined();
    expect(weaponOf({ index: 'trident-of-fish-command', base: 'longsword' }, content)).toBeUndefined();
    expect(weaponOf({ index: 'longsword', base: 'dagger' }, content)).toBeUndefined();
    expect(weaponOf({ index: 'cloak-of-protection' }, content)).toBeUndefined();
    expect(armorOf({ index: 'cloak-of-protection' }, content)).toBeUndefined();
  });

  it('keeps two magic weapons of different make apart in a bag, and counts two of the same together', () => {
    const bag: InventoryItem[] = [];
    addItems(bag, [SWORD, { index: 'weapon-1', base: 'rapier', count: 1 }, SWORD, { index: 'longsword', count: 1 }]);
    expect(bag.map((item) => [itemKey(item), item.count])).toEqual([['weapon-1:longsword', 2], ['weapon-1:rapier', 1], ['longsword', 1]]);
  });
});

describe('a magic weapon', () => {
  it('is the plain weapon with its bonus on attack and damage: the same training, mastery and kind', () => {
    // Aldric has mastered the Longsword; the magic one is a Longsword still.
    const aldric = carrying('aldric', 5, SWORD);
    const view = characterView(aldric, content);
    const plain = view.attacks.find((attack) => attack.weapon === 'longsword')!;
    const magic = view.attacks.find((attack) => attack.weapon === 'weapon-1:longsword')!;
    expect(magic).toEqual({ ...plain, weapon: 'weapon-1:longsword', made: 'longsword', name: 'Longsword +1', attackBonus: plain.attackBonus + 1 });
    expect(magic.mastery).toBe(true);
    expect(bagged(aldric, 'weapon-1:longsword')).toMatchObject({ index: 'weapon-1', base: 'longsword', name: 'Longsword +1', magic: { rarity: 'uncommon', slot: 'weapon', made: 'longsword', active: true, summary: ['Attack and damage rolls +1'] } });

    const enc = turnOf(arena([characterCombatant(aldric, content, 'near'), monster('ogre', 'o1', 'near')]), 'aldric');
    const options = turnOptions(enc, 'aldric').attacks;
    const [sword, blade] = ['longsword', 'weapon-1:longsword'].map((weapon) => options.find((attack) => attack.weapon === weapon)!);
    expect(blade).toMatchObject({ name: 'Longsword +1', made: 'longsword', attackBonus: sword!.attackBonus + 1 });
    expect([sword!.damage, blade!.damage]).toEqual(['1d8+4', '1d8+5']);
    // 1d8 (4) + 2 Strength + 2 Dueling + 1 from the blade.
    const blow = act(enc, hit('aldric', 'o1', 'weapon-1:longsword'), d20s([15], 4));
    expect(eventsOf(blow.events, 'attack')[0]).toMatchObject({ attack: 'Longsword +1', hit: true, roll: { total: 15 + sword!.attackBonus + 1 } });
    expect(eventsOf(blow.events, 'damage')[0]!.parts[0]).toMatchObject({ dice: '1d8+5', total: 9 });
    // Sap, the Longsword's mastery, comes with the hit.
    expect(blow.encounter.combatants.o1!.effects.map((effect) => effect.id)).toContain('sapped');
  });
});

describe('what a character has on', () => {
  it('is armor by its key, with the bonus of magic armor in the Armor Class', () => {
    const aldric = carrying('aldric', 5, MAIL);
    const before = characterView(aldric, content).armorClass;
    expect(bagged(aldric, 'armor-1:chain-mail')).toMatchObject({ name: 'Chain Mail +1', wear: 'armor', on: false, armorClass: before + 1, magic: { made: 'chain-mail', active: false, summary: ['Armor Class +1'] } });
    equip(aldric, { armor: 'armor-1:chain-mail' }, content);
    expect(characterView(aldric, content)).toMatchObject({ armorClass: before + 1, equipped: { armor: 'armor-1:chain-mail' } });
    expect(bagged(aldric, 'armor-1:chain-mail')).toMatchObject({ on: true, magic: { active: true } });
    expect(bagged(aldric, 'chain-mail')).toMatchObject({ on: false, armorClass: before });
    // In a fight the bonus is a part of its own on top of the armor.
    const fighting = characterCombatant(aldric, content, 'near');
    expect(fighting).toMatchObject({ ac: before, armored: true, heavyArmor: true, mods: { ac: [{ label: 'Chain Mail +1', value: 1 }] } });
    expect(() => equip(aldric, { armor: 'armor-1:plate-armor' }, content)).toThrow('is not in the inventory');
    expect(() => wear(carrying('tavi', 5, MAIL), 'armor-1:chain-mail', true, content)).toThrow('has no training with heavy armor');
  });

  it('is one shield, plain or magic', () => {
    const aldric = carrying('aldric', 5, one('shield-2'));
    const plain = characterView(aldric, content).armorClass;
    expect(aldric.equipped.shield).toBe(true);
    expect(bagged(aldric, 'shield')).toMatchObject({ wear: 'shield', on: true });
    expect(bagged(aldric, 'shield-2')).toMatchObject({ name: 'Shield +2', wear: 'shield', on: false, armorClass: plain + 2 });
    wear(aldric, 'shield-2', true, content);
    expect(aldric.equipped).toMatchObject({ shield: true, worn: ['shield-2'] });
    expect(characterView(aldric, content).armorClass).toBe(plain + 2);
    expect([bagged(aldric, 'shield').on, bagged(aldric, 'shield-2').on]).toEqual([false, true]);
    // Taking the plain one off does nothing while the magic one is on the arm; the old message takes off whichever it is.
    wear(aldric, 'shield', false, content);
    expect(aldric.equipped.shield).toBe(true);
    equip(aldric, { shield: false }, content);
    expect(aldric.equipped).toEqual({ armor: aldric.equipped.armor, shield: false });
    expect(characterView(aldric, content).armorClass).toBe(plain - 2);
    equip(aldric, { shield: true }, content);
    expect(characterView(aldric, content).armorClass).toBe(plain);
  });

  it('is one cloak and two rings: a second of a kind needs the place of the first', () => {
    const maren = carrying('maren', 5, one('cloak-of-elvenkind'), one('cloak-of-protection'), one('ring-of-protection'), one('ring-of-swimming'), one('ring-of-warmth'), one('bag-of-holding'));
    wear(maren, 'cloak-of-elvenkind', true, content);
    expect(() => wear(maren, 'cloak-of-protection', true, content)).toThrow('Maren already wears Cloak of Elvenkind: take it off first');
    // The bag says the same before anyone tries: what stands in the way, and nothing for a thing that has room or is on.
    expect(bagged(maren, 'cloak-of-protection').inTheWay).toEqual(['cloak-of-elvenkind']);
    expect(bagged(maren, 'cloak-of-elvenkind').inTheWay).toBeUndefined();
    wear(maren, 'ring-of-protection', true, content);
    expect(bagged(maren, 'ring-of-swimming').inTheWay).toBeUndefined();
    wear(maren, 'ring-of-swimming', true, content);
    expect(() => wear(maren, 'ring-of-warmth', true, content)).toThrow('already wears Ring of Protection and Ring of Swimming: take one off first');
    expect(bagged(maren, 'ring-of-warmth').inTheWay).toEqual(['ring-of-protection', 'ring-of-swimming']);
    wear(maren, 'ring-of-swimming', false, content);
    wear(maren, 'ring-of-warmth', true, content);
    expect(maren.equipped.worn).toEqual(['cloak-of-elvenkind', 'ring-of-protection', 'ring-of-warmth']);
    expect(bagged(maren, 'ring-of-warmth')).toMatchObject({ on: true, magic: { slot: 'ring', worn: true } });
    expect(bagged(maren, 'cloak-of-protection')).toMatchObject({ on: false, magic: { slot: 'cloak', worn: true, active: false } });
    expect(() => wear(maren, 'bag-of-holding', true, content)).toThrow('Bag of Holding is not something to put on');
    expect(() => wear(maren, 'boots-of-elvenkind', true, content)).toThrow('Boots of Elvenkind is not in the inventory');
    wear(maren, 'cloak-of-elvenkind', false, content);
    wear(maren, 'ring-of-protection', false, content);
    wear(maren, 'ring-of-warmth', false, content);
    expect(maren.equipped.worn).toBeUndefined();
  });
});

describe('Attunement', () => {
  it('is what makes an item that asks for it work, and the item has to be worn as well', () => {
    const maren = carrying('maren', 5, one('cloak-of-protection'));
    const plain = characterView(maren, content);
    wear(maren, 'cloak-of-protection', true, content);
    expect(bagged(maren, 'cloak-of-protection').magic).toMatchObject({ attunement: 'open', active: false, summary: ['Armor Class +1', 'Saving throws +1'] });
    expect(characterView(maren, content).armorClass).toBe(plain.armorClass);
    attune(maren, 'cloak-of-protection', true, content);
    const cloaked = characterView(maren, content);
    expect(bagged(maren, 'cloak-of-protection').magic).toMatchObject({ attunement: 'attuned', active: true });
    expect(cloaked.attunement).toEqual({ attuned: ['cloak-of-protection'], forming: [], limit: 3 });
    expect(cloaked.armorClass).toBe(plain.armorClass + 1);
    // The sheet a player reads has the bonus in every save; the build's own sheet does not.
    expect(cloaked.sheet.savingThrows).toEqual(Object.fromEntries(Object.entries(plain.sheet.savingThrows).map(([ability, bonus]) => [ability, bonus + 1])));
    wear(maren, 'cloak-of-protection', false, content);
    expect(characterView(maren, content).armorClass).toBe(plain.armorClass);
  });

  it('holds three items, one of a kind, and only for those the item binds to', () => {
    const maren = carrying('maren', 5, one('cloak-of-protection'), { index: 'ring-of-protection', count: 2 }, one('stone-of-good-luck-luckstone'), one('mantle-of-spell-resistance'), one('ring-of-swimming'));
    attune(maren, 'cloak-of-protection', true, content);
    attune(maren, 'ring-of-protection', true, content);
    attune(maren, 'ring-of-protection', true, content);
    attune(maren, 'stone-of-good-luck-luckstone', true, content);
    expect(maren.attuned).toEqual(['cloak-of-protection', 'ring-of-protection', 'stone-of-good-luck-luckstone']);
    expect(() => attune(maren, 'mantle-of-spell-resistance', true, content)).toThrow('Maren is attuned to 3 magic items already: end one bond first');
    expect(() => attune(maren, 'ring-of-swimming', true, content)).toThrow('Ring of Swimming needs no Attunement');
    expect(() => attune(maren, 'boots-of-elvenkind', true, content)).toThrow('is not in the inventory');
    attune(maren, 'ring-of-protection', false, content);
    attune(maren, 'mantle-of-spell-resistance', true, content);
    expect(maren.attuned).toEqual(['cloak-of-protection', 'stone-of-good-luck-luckstone', 'mantle-of-spell-resistance']);

    // A Holy Avenger binds to a Paladin and to nobody else: the rule data says who.
    const blade: InventoryItem = { index: 'holy-avenger', base: 'longsword', count: 1 };
    expect(() => attune(carrying('lira', 5, blade), 'holy-avenger:longsword', true, content)).toThrow('Holy Avenger (Longsword) binds only to a Paladin');
    const aldric = carrying('aldric', 5, blade);
    expect(characterView(carrying('lira', 5, blade), content).inventory.at(-1)!.magic!.attunement).toBe('barred');
    attune(aldric, 'holy-avenger:longsword', true, content);
    expect(aldric.attuned).toEqual(['holy-avenger:longsword']);
    // A staff for three classes, and a wand for anyone who casts spells.
    expect(content.magicItem!('staff-of-healing')!.attunement).toEqual({ classes: ['cleric', 'bard', 'druid'] });
    expect(() => attune(carrying('tavi', 5, one('staff-of-healing')), 'staff-of-healing', true, content)).toThrow('Staff of Healing binds only to a Cleric or a Bard or a Druid');
    expect(() => attune(carrying('lira', 5, one('wand-of-the-war-mage-1')), 'wand-of-the-war-mage-1', true, content)).toThrow('binds only to someone who casts spells');
    expect(content.magicItem!('cloak-of-protection')!.attunement).toBe(true);
  });

  it('forms over a rest when the table plays it by the book', () => {
    const maren = carrying('maren', 5, one('cloak-of-protection'), one('ring-of-protection'), one('stone-of-good-luck-luckstone'), one('mantle-of-spell-resistance'));
    wear(maren, 'cloak-of-protection', true, content);
    const plain = characterView(maren, content).armorClass;
    attune(maren, 'cloak-of-protection', true, content, 'rest');
    expect(maren).toMatchObject({ attuning: ['cloak-of-protection'] });
    expect(characterView(maren, content)).toMatchObject({ armorClass: plain, attunement: { attuned: [], forming: ['cloak-of-protection'] } });
    expect(bagged(maren, 'cloak-of-protection').magic).toMatchObject({ attunement: 'forming', active: false });
    // A bond that is forming takes one of the three places.
    attune(maren, 'ring-of-protection', true, content, 'rest');
    attune(maren, 'stone-of-good-luck-luckstone', true, content, 'rest');
    expect(() => attune(maren, 'mantle-of-spell-resistance', true, content, 'rest')).toThrow('attuned to 3 magic items already');
    attune(maren, 'stone-of-good-luck-luckstone', false, content);
    const rested = shortRest(maren, content, fixedRng([])).character;
    expect(rested.attuning).toBeUndefined();
    expect(rested.attuned).toEqual(['cloak-of-protection', 'ring-of-protection']);
    expect(characterView(rested, content).armorClass).toBe(plain + 1);
    attune(rested, 'mantle-of-spell-resistance', true, content, 'rest');
    expect(longRest(rested, content, fixedRng([4, 4, 4, 4])).character.attuned).toEqual(['cloak-of-protection', 'ring-of-protection', 'mantle-of-spell-resistance']);
  });

  it('ends with the item: what leaves the bag is no longer worn or bound', () => {
    const aldric = carrying('aldric', 5, MAIL, one('shield-2'), one('cloak-of-protection'));
    wear(aldric, 'armor-1:chain-mail', true, content);
    wear(aldric, 'shield-2', true, content);
    wear(aldric, 'cloak-of-protection', true, content);
    attune(aldric, 'cloak-of-protection', true, content);
    aldric.inventory = aldric.inventory.filter((item) => !['armor-1', 'shield-2', 'cloak-of-protection'].includes(item.index));
    dropUnowned(aldric, content);
    // The plain shield is still in the bag, so there is still a shield on the arm.
    expect(aldric.equipped).toEqual({ shield: true, worn: [] });
    expect(aldric.attuned).toEqual([]);
    aldric.inventory = aldric.inventory.filter((item) => item.index !== 'shield');
    dropUnowned(aldric, content);
    expect(aldric.equipped.shield).toBe(false);
  });
});

describe('what a magic item gives', () => {
  const cloaked = (id: HeroId = 'maren'): Character => {
    const character = carrying(id, 5, one('cloak-of-protection'), one('stone-of-good-luck-luckstone'), one('boots-of-elvenkind'), one('mantle-of-spell-resistance'));
    wear(character, 'cloak-of-protection', true, content);
    wear(character, 'boots-of-elvenkind', true, content);
    attune(character, 'cloak-of-protection', true, content);
    attune(character, 'stone-of-good-luck-luckstone', true, content);
    return character;
  };

  it('is in the saves and checks the GM asks for, under the name of the item', () => {
    const plain = hero('maren', 5);
    const maren = cloaked();
    const asked: RollRequest[] = [];
    const decisions: Decisions = { ask: (request) => (asked.push(request), request.fallback) };
    const save = characterSave(maren, content, { ability: 'dex', dc: 12 }, fixedRng([10]), decisions);
    expect(save.modifier).toBe(characterSave(plain, content, { ability: 'dex', dc: 12 }, fixedRng([10])).modifier + 2);
    expect(asked[0]!.bonuses.slice(-2)).toEqual([{ label: 'Cloak of Protection', value: 1 }, { label: 'Stone of Good Luck (Luckstone)', value: 1 }]);
    // The Luckstone is in every check; the boots make a Stealth check easier, and no other.
    const stealth = characterCheck(maren, content, { skill: 'stealth', dc: 12 }, fixedRng([3, 14]), decisions);
    expect(stealth).toMatchObject({ advantage: ['Boots of Elvenkind'], natural: 14, modifier: characterCheck(plain, content, { skill: 'stealth', dc: 12, mode: 'advantage' }, fixedRng([3, 14])).modifier + 1 });
    expect(asked[1]!.bonuses.at(-1)).toEqual({ label: 'Stone of Good Luck (Luckstone)', value: 1 });
    expect(characterCheck(maren, content, { skill: 'perception', dc: 12 }, fixedRng([10])).advantage).toEqual([]);
    // The sheet a player reads shows the same numbers.
    const view = characterView(maren, content);
    expect(view.sheet.skills.stealth).toBe(characterView(plain, content).sheet.skills.stealth + 1);
    expect(view.sheet.passivePerception).toBe(characterView(plain, content).sheet.passivePerception + 1);
    expect(view.sheet.initiativeBonus).toBe(characterView(plain, content).sheet.initiativeBonus + 1);
  });

  it('is in a fight: Armor Class, saves with the part named, and Advantage against spells from the mantle', () => {
    const maren = cloaked();
    wear(maren, 'cloak-of-protection', false, content);
    wear(maren, 'mantle-of-spell-resistance', true, content);
    attune(maren, 'mantle-of-spell-resistance', true, content);
    const plain = characterCombatant(hero('maren', 5), content, 'near');
    const fighting = characterCombatant(maren, content, 'near');
    expect(fighting.ac).toBe(plain.ac);
    expect(fighting.mods).toEqual({
      saves: [{ label: 'Stone of Good Luck (Luckstone)', value: 1 }],
      checks: [{ label: 'Stone of Good Luck (Luckstone)', value: 1 }],
      edges: [{ label: 'Boots of Elvenkind', mode: 'advantage', on: 'check', skill: 'stealth' }, { label: 'Mantle of Spell Resistance', mode: 'advantage', on: 'save', magic: true }],
    });
    // Tavi's Burning Hands: a Dexterity save against a spell, two d20s for the mantle and +1 from the stone.
    const enc = turnOf(arena([fighting, foe(hero('tavi', 2), 'near')]), 'tavi');
    const burnt = saveOf(act(enc, cast('tavi', 'burning-hands', { targets: ['maren'] }), d20s([4, 9], 3)));
    expect(burnt).toMatchObject({ combatantId: 'maren', ability: 'dex', roll: { rolls: [4, 9], mode: 'advantage', total: 9 + plain.saveBonuses!.dex! + 1 } });
  });

  it('is nothing for someone without the item, and a character from before magic items opens as it was', () => {
    const old = hero('maren', 5);
    expect(old.attuned).toBeUndefined();
    expect(old.equipped.worn).toBeUndefined();
    expect(characterView(old, content)).toMatchObject({ attunement: { attuned: [], forming: [], limit: 3 } });
    expect(characterCombatant(old, content, 'near').mods).toBeUndefined();
  });
});

describe('a magic item that changes the sheet itself', () => {
  /** The character with the things in its bag, on and bound. */
  const with_ = (id: HeroId, level: number, ...items: InventoryItem[]): Character => {
    const character = carrying(id, level, ...items);
    for (const item of items) {
      const key = itemKey(item);
      const def = content.magicItem!(item.index)!;
      if (bagged(character, key).magic!.worn || def.slot === 'armor' || def.slot === 'shield') wear(character, key, true, content);
      if (def.attunement) attune(character, key, true, content);
    }
    return character;
  };

  it('sets an ability score, and everything worked out from the score follows', () => {
    // Aldric: Intelligence 8.
    const plain = characterView(hero('aldric', 5), content).sheet;
    const aldric = with_('aldric', 5, one('headband-of-intellect'));
    const sheet = characterView(aldric, content).sheet;
    expect(sheet.abilities).toEqual({ ...plain.abilities, int: 19 });
    expect(sheet.abilityModifiers.int).toBe(4);
    expect(sheet.skills.arcana - plain.skills.arcana).toBe(5);
    expect(sheet.savingThrows.int - plain.savingThrows.int).toBe(5);
    expect(characterCombatant(aldric, content, 'near').abilities.int).toBe(19);
    expect(bagged(aldric, 'headband-of-intellect').magic).toMatchObject({ slot: 'head', active: true, summary: ['Intelligence 19'] });
    // Off the head it is nothing; and without Attunement neither.
    wear(aldric, 'headband-of-intellect', false, content);
    expect(sheetOf(aldric, content).abilities.int).toBe(8);
    wear(aldric, 'headband-of-intellect', true, content);
    attune(aldric, 'headband-of-intellect', false, content);
    expect(sheetOf(aldric, content).abilities.int).toBe(8);
    // Tavi's own Intelligence of 17 becomes 19 too, and the DC of her spells with it.
    const tavi = with_('tavi', 3, one('headband-of-intellect'));
    const before = characterView(hero('tavi', 3), content).sheet;
    expect(before.abilities.int).toBe(17);
    expect(characterView(tavi, content).sheet.spellcasting).toMatchObject({ saveDc: before.spellcasting!.saveDc + 1, attackBonus: before.spellcasting!.attackBonus + 1 });
  });

  it('raises a score no further than 20, and sets one only where it is lower', () => {
    const scores = { str: 20, dex: 19, con: 13, int: 10, wis: 10, cha: 10 };
    expect(changedScores(scores, undefined)).toBe(scores);
    expect(changedScores(scores, [{ label: 'a', ability: 'str', to: 19 }, { label: 'b', ability: 'dex', by: 2 }, { label: 'c', ability: 'con', by: 2 }, { label: 'd', ability: 'int', to: 19 }])).toEqual({ str: 20, dex: 20, con: 15, int: 19, wis: 10, cha: 10 });
    // What raises comes before what sets: a Strength of 16 with both is 21, not 23.
    expect(changedScores({ ...scores, str: 16 }, [{ label: 'belt', ability: 'str', to: 21 }, { label: 'stone', ability: 'str', by: 2 }]).str).toBe(21);
    // A belt of giant strength is one item for each kind of giant.
    const lira = with_('lira', 5, one('belt-of-giant-strength-frost'));
    expect(sheetOf(lira, content).abilities.str).toBe(23);
    expect(bagged(lira, 'belt-of-giant-strength-frost')).toMatchObject({ name: 'Belt of Frost Giant Strength', magic: { rarity: 'very-rare', slot: 'waist', summary: ['Strength 23'] } });
    expect(content.magicItem!('belt-of-giant-strength')).toBeUndefined();
  });

  it('gives Hit Points with Constitution, and takes them back when it comes off', () => {
    const tavi = with_('tavi', 5, one('amulet-of-health'));
    const plain = hitPointMaximum(sheetOf(hero('tavi', 5), content), []);
    // Constitution 14 to 19: two more Hit Points for each level.
    const raised = hitPointMaximum(sheetOf(tavi, content), tavi.longEffects);
    expect(raised).toBe(plain + 10);
    tavi.hp = raised;
    wear(tavi, 'amulet-of-health', false, content);
    expect(tavi.hp).toBe(plain);
    // The same when the bond ends, and when the amulet changes hands.
    const lira = with_('lira', 5, one('amulet-of-health'));
    lira.hp = hitPointMaximum(sheetOf(lira, content), []);
    attune(lira, 'amulet-of-health', false, content);
    expect(lira.hp).toBe(hitPointMaximum(sheetOf(hero('lira', 5), content), []));
    const doran = with_('doran', 5, one('amulet-of-health'));
    doran.hp = hitPointMaximum(sheetOf(doran, content), []);
    doran.inventory = doran.inventory.filter((item) => item.index !== 'amulet-of-health');
    settleGear(doran, content);
    expect(doran).toMatchObject({ hp: hitPointMaximum(sheetOf(hero('doran', 5), content), []), attuned: [] });
  });

  it('gives Resistance and Immunity, in a fight and outside one', () => {
    const lira = with_('lira', 5, one('ring-of-resistance-fire'), one('periapt-of-proof-against-poison'), { index: 'armor-of-resistance-cold', base: 'chain-mail', count: 1 });
    expect(sheetOf(lira, content)).toMatchObject({ resistances: ['fire', 'cold'], immunities: ['poison'], conditionImmunities: ['poisoned'] });
    expect(characterCombatant(lira, content, 'near')).toMatchObject({ resistances: ['fire', 'cold'], immunities: ['poison'], conditionImmunities: ['poisoned'] });
    expect(bagged(lira, 'ring-of-resistance-fire')).toMatchObject({ name: 'Ring of Fire Resistance', magic: { summary: ['Resistance to Fire damage'] } });
    expect(bagged(lira, 'armor-of-resistance-cold:chain-mail').name).toBe('Chain Mail of Cold Resistance');
    expect(bagged(lira, 'periapt-of-proof-against-poison').magic!.summary).toEqual(['Immunity to Poison damage', 'Immunity to the Poisoned condition']);
    // Tavi's Burning Hands: 3d6 (4, 4, 4) on a failed save, half of it through the ring.
    const enc = turnOf(arena([characterCombatant(lira, content, 'near'), foe(hero('tavi', 2), 'near')]), 'tavi');
    const burnt = act(enc, cast('tavi', 'burning-hands', { targets: ['lira'] }), d20s([2], 4));
    expect(eventsOf(burnt.events, 'damage')[0]).toMatchObject({ targetId: 'lira', amount: 6, adjustments: ['resistance'] });
    // A character from before has no such fields at all.
    expect(sheetOf(hero('lira', 5), content)).not.toHaveProperty('immunities');
  });

  it('is the Belt of Dwarvenkind: Constitution, Poison, and the saves against being Poisoned', () => {
    const tavi = with_('tavi', 5, one('belt-of-dwarvenkind'));
    const sheet = sheetOf(tavi, content);
    expect(sheet.abilities.con).toBe(16);
    expect(sheet.resistances).toContain('poison');
    expect(characterSave(tavi, content, { ability: 'con', dc: 12, against: ['poisoned'] }, fixedRng([3, 12])).advantage).toEqual(['Belt of Dwarvenkind']);
    expect(characterSave(tavi, content, { ability: 'con', dc: 12 }, fixedRng([3])).advantage).toEqual([]);
    const mods = gearModifiers(tavi, content);
    expect(edgesFor(mods, { on: 'save', ability: 'con', against: ['poisoned'] }).advantage).toEqual(['Belt of Dwarvenkind']);
    expect(edgesFor(mods, { on: 'save', ability: 'con', against: ['frightened'] }).advantage).toEqual([]);
    expect(bagged(tavi, 'belt-of-dwarvenkind').magic!.summary).toEqual(['Constitution +2 (to 20 at most)', 'Resistance to Poison damage', 'Advantage on saving throws against the Poisoned condition']);
  });
});

describe('magic armor that is more than a bonus', () => {
  it('is light when it is Mithral, needs no training when it is Elven Chain, and helps only the unarmored when it is a bracer', () => {
    const plate = armorOf({ index: 'mithral-armor', base: 'plate-armor' }, content)!;
    expect(content.armor('plate-armor')).toMatchObject({ strMinimum: 15, stealthDisadvantage: true });
    expect(plate).toMatchObject({ name: 'Mithral Armor (Plate Armor)', baseAc: 18, strMinimum: 0, stealthDisadvantage: false });
    // Tavi has no training with Medium armor, and wears Elven Chain all the same.
    const tavi = carrying('tavi', 5, { index: 'elven-chain', base: 'chain-shirt', count: 1 }, { index: 'armor-1', base: 'chain-shirt', count: 1 }, one('bracers-of-defense'));
    const bare = characterView(tavi, content).armorClass;
    expect(bagged(tavi, 'elven-chain:chain-shirt')).toMatchObject({ wear: 'armor', magic: { summary: ['Armor Class +1', 'Needs no training with armor'] } });
    expect(bagged(tavi, 'armor-1:chain-shirt').wear).toBeUndefined();
    expect(() => wear(tavi, 'armor-1:chain-shirt', true, content)).toThrow('has no training with medium armor');
    // Bracers of Defense: +2 with nothing else on.
    wear(tavi, 'bracers-of-defense', true, content);
    attune(tavi, 'bracers-of-defense', true, content);
    expect(characterView(tavi, content).armorClass).toBe(bare + 2);
    expect(bagged(tavi, 'bracers-of-defense').magic).toMatchObject({ active: true, summary: ['Armor Class +2', 'Only without armor and without a Shield'] });
    // Chain Shirt 13 + Dexterity 2 + 1: the bracers sleep under armor.
    wear(tavi, 'elven-chain:chain-shirt', true, content);
    expect(characterView(tavi, content).armorClass).toBe(16);
    expect(bagged(tavi, 'bracers-of-defense').magic!.active).toBe(false);
  });

  it('turns a Critical Hit into a hit when it is Adamantine', () => {
    const lira = carrying('lira', 5, { index: 'adamantine-armor', base: 'chain-mail', count: 1 });
    const struck = (wearing: boolean) => {
      const target = structuredClone(lira);
      if (wearing) wear(target, 'adamantine-armor:chain-mail', true, content);
      const enc = turnOf(arena([characterCombatant(target, content, 'near'), monster('ogre', 'o1', 'near')]), 'o1');
      return eventsOf(act(enc, hit('o1', 'lira', enc.combatants.o1!.attacks![0]!.name), d20s([20], 3)).events, 'attack')[0]!;
    };
    expect(struck(false)).toMatchObject({ hit: true, critical: true });
    expect(struck(true)).toMatchObject({ hit: true, critical: false });
  });
});

describe('what a magic item gives a weapon or a spell', () => {
  it('is proficiency and damage with a bow from Bracers of Archery', () => {
    // Tavi is trained with Simple weapons only.
    const tavi = carrying('tavi', 5, one('longbow'), { index: 'arrows', count: 20 }, one('bracers-of-archery'));
    const bow = () => characterView(tavi, content).attacks.find((attack) => attack.weapon === 'longbow')!;
    const untrained = bow();
    expect(untrained.proficient).toBe(false);
    wear(tavi, 'bracers-of-archery', true, content);
    attune(tavi, 'bracers-of-archery', true, content);
    expect(bow()).toMatchObject({ proficient: true, attackBonus: untrained.attackBonus + 3 });
    expect(bagged(tavi, 'bracers-of-archery').magic!.summary).toEqual(['Longbow and Shortbow: damage rolls +2, proficiency']);
    const enc = turnOf(arena([characterCombatant(tavi, content, 'near'), monster('ogre', 'o1', 'far')]), 'tavi');
    // 1d8 (5) + 2 Dexterity + 2 from the bracers.
    const shot = act(enc, hit('tavi', 'o1', 'longbow'), d20s([15], 5));
    expect(eventsOf(shot.events, 'damage')[0]!.parts[0]).toMatchObject({ total: 9 });
  });

  it('is in the attack rolls of spells from a Wand of the War Mage, under its name', () => {
    const tavi = carrying('tavi', 5, one('wand-of-the-war-mage-2'));
    const plain = characterView(tavi, content).sheet.spellcasting!;
    attune(tavi, 'wand-of-the-war-mage-2', true, content);
    expect(characterView(tavi, content).sheet.spellcasting).toMatchObject({ attackBonus: plain.attackBonus + 2, saveDc: plain.saveDc });
    expect(bagged(tavi, 'wand-of-the-war-mage-2').magic).toMatchObject({ slot: 'held', attunement: 'attuned', active: true, summary: ['Spell attack rolls +2'] });
    const enc = turnOf(arena([characterCombatant(tavi, content, 'near'), monster('ogre', 'o1', 'near')]), 'tavi');
    expect(turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'fire-bolt')!.rolls![0]!.attack).toBe(plain.attackBonus + 2);
    const bolt = eventsOf(act(enc, cast('tavi', 'fire-bolt', { targets: ['o1'] }), d20s([10], 4)).events, 'attack')[0]!;
    expect(bolt.roll.total).toBe(10 + plain.attackBonus + 2);
    // A weapon in the same hand gets nothing from the wand.
    const staff = eventsOf(act(enc, hit('tavi', 'o1', 'quarterstaff'), d20s([10], 4)).events, 'attack')[0]!;
    expect(staff.roll.total).toBe(10 + characterView(tavi, content).attacks.find((attack) => attack.weapon === 'quarterstaff')!.attackBonus);
  });

  it('is in the DC of spells from a Robe of the Archmagi, and spell attacks fail against a Spellguard Shield', () => {
    const tavi = carrying('tavi', 5, one('robe-of-the-archmagi'));
    const plain = characterView(tavi, content).sheet.spellcasting!;
    wear(tavi, 'robe-of-the-archmagi', true, content);
    attune(tavi, 'robe-of-the-archmagi', true, content);
    expect(characterView(tavi, content).sheet.spellcasting!.saveDc).toBe(plain.saveDc + 2);
    const lira = carrying('lira', 5, one('spellguard-shield'));
    wear(lira, 'spellguard-shield', true, content);
    attune(lira, 'spellguard-shield', true, content);
    const enc = turnOf(arena([characterCombatant(tavi, content, 'near'), foe(lira, 'near')]), 'tavi');
    const burnt = saveOf(act(enc, cast('tavi', 'burning-hands', { targets: ['lira'] }), d20s([4, 9], 3)));
    expect(burnt).toMatchObject({ dc: plain.saveDc + 2, roll: { mode: 'advantage' } });
    const bolt = eventsOf(act(enc, cast('tavi', 'fire-bolt', { targets: ['lira'] }), d20s([15, 6], 4)).events, 'attack')[0]!;
    expect(bolt.roll).toMatchObject({ mode: 'disadvantage', natural: 6, disadvantage: ['Spellguard Shield'] });
  });
});

describe('what a magic weapon does when it hits', () => {
  /** A hero with a magic weapon that works for it, in a fight with one monster. */
  const armed = (id: HeroId, level: number, weapon: InventoryItem): Character => {
    const character = carrying(id, level, weapon);
    if (content.magicItem!(weapon.index)!.attunement) attune(character, itemKey(weapon), true, content);
    return character;
  };
  const against = (character: Character, index: string, zone = 'near') => turnOf(arena([characterCombatant(character, content, 'near'), monster(index, 'm1', zone)]), character.id);
  const blow = (id: HeroId, weapon: InventoryItem, index: string, faces: number[], other = 1) => {
    const enc = against(armed(id, 5, weapon), index);
    return act(enc, hit(id, 'm1', itemKey(weapon)), d20s(faces, other));
  };

  it('is more dice of the hit, which a Critical Hit doubles, and nothing in a hand the weapon is not bound to', () => {
    const tongue: InventoryItem = { index: 'flame-tongue', base: 'longsword', count: 1 };
    expect(parts(blow('lira', tongue, 'ogre', [15]))).toEqual([expect.stringMatching(/^Flame Tongue \(Longsword\) 1d8\+\d+ slashing$/), 'Flame Tongue (Longsword) 2d6 fire']);
    expect(eventsOf(blow('lira', tongue, 'ogre', [20]).events, 'damage')[0]!.parts[1]!.rolls).toHaveLength(4);
    // Without the bond it is a Longsword under a grand name.
    const unbound = carrying('lira', 5, tongue);
    expect(parts(act(against(unbound, 'ogre'), hit('lira', 'm1', 'flame-tongue:longsword'), d20s([15])))).toHaveLength(1);
    expect(bagged(unbound, 'flame-tongue:longsword').magic!.summary).toEqual(['On a hit: 2d6 Fire damage more']);
  });

  it('is of the weapon\'s own damage type where none is named, and only against the creatures it is made for', () => {
    const slayer: InventoryItem = { index: 'dragon-slayer', base: 'longsword', count: 1 };
    expect(parts(blow('lira', slayer, 'red-dragon-wyrmling', [15]))[1]).toBe('Dragon Slayer (Longsword) 3d6 slashing');
    expect(parts(blow('lira', slayer, 'ogre', [15]))).toHaveLength(1);
    expect(bagged(carrying('lira', 5, slayer), 'dragon-slayer:longsword').magic!.summary).toEqual(['Attack and damage rolls +1', 'On a hit against a Dragon: 3d6 damage more']);
    expect(parts(blow('lira', { index: 'vicious-weapon', base: 'mace', count: 1 }, 'ogre', [15]))[1]).toBe('Vicious Weapon (Mace) 2d6 bludgeoning');
  });

  it('knocks a Giant down with a Giant Slayer, unless the Giant makes its save', () => {
    const slayer: InventoryItem = { index: 'giant-slayer', base: 'longsword', count: 1 };
    const felled = blow('lira', slayer, 'ogre', [15, 3]);
    expect(parts(felled)[1]).toBe('Giant Slayer (Longsword) 2d6 slashing');
    expect(saveOf(felled)).toMatchObject({ ability: 'str', dc: 15, success: false });
    expect(felled.encounter.combatants.m1!.conditions.map((state) => state.id)).toContain('prone');
    expect(blow('lira', slayer, 'ogre', [15, 19]).encounter.combatants.m1!.conditions.map((state) => state.id)).not.toContain('prone');
    // What is no Giant makes no save.
    expect(eventsOf(blow('lira', slayer, 'skeleton', [15]).events, 'save')).toEqual([]);
    expect(bagged(carrying('lira', 5, slayer), 'giant-slayer:longsword').magic!.summary[1]).toBe('On a hit against a Giant: 2d6 damage more, DC 15 Strength saving throw or Prone');
  });

  it('destroys the Undead a Mace of Disruption leaves weak, and frightens the one that makes its save', () => {
    const mace = one('mace-of-disruption');
    const destroyed = blow('lira', mace, 'skeleton', [15, 3]);
    expect(parts(destroyed)[1]).toBe('Mace of Disruption 2d6 radiant');
    expect(saveOf(destroyed)).toMatchObject({ ability: 'wis', dc: 15, success: false });
    expect(destroyed.encounter.combatants.m1).toMatchObject({ dead: true, hp: 0 });
    const shaken = blow('lira', mace, 'skeleton', [15, 19]).encounter.combatants.m1!;
    expect(shaken.dead).toBeFalsy();
    expect(shaken.conditions.find((state) => state.id === 'frightened')).toMatchObject({ sourceId: 'lira', until: { at: 'end', of: 'lira' } });
    // A wight has more than 25 Hit Points left: the light burns it, and that is all.
    const wight = blow('lira', mace, 'wight', [15]);
    expect(parts(wight)).toHaveLength(2);
    expect(eventsOf(wight.events, 'save')).toEqual([]);
    // An ogre is neither a Fiend nor an Undead.
    expect(parts(blow('lira', mace, 'ogre', [15]))).toHaveLength(1);
    expect(bagged(carrying('lira', 5, mace), 'mace-of-disruption').magic!.summary).toEqual([
      'On a hit against a Fiend or an Undead: 2d6 Radiant damage more',
      'On a hit against a Fiend or an Undead that leaves it with 25 Hit Points or fewer: DC 15 Wisdom saving throw or it dies (Frightened on a success)',
    ]);
  });

  it('strikes a Construct harder with a Mace of Smiting, and a 20 breaks one that is nearly broken', () => {
    const mace = one('mace-of-smiting');
    const lira = armed('lira', 5, mace);
    const shown = characterView(lira, content).attacks.find((attack) => attack.weapon === 'mace-of-smiting')!.attackBonus;
    const atOgre = act(against(lira, 'ogre'), hit('lira', 'm1', 'mace-of-smiting'), d20s([10]));
    const atArmor = act(against(lira, 'animated-armor'), hit('lira', 'm1', 'mace-of-smiting'), d20s([12]));
    expect(eventsOf(atOgre.events, 'attack')[0]!.roll.total).toBe(10 + shown);
    expect(eventsOf(atArmor.events, 'attack')[0]!.roll.total).toBe(12 + shown + 2);
    // The +3 is in the damage as well.
    const [plain, smiting] = [atOgre, atArmor].map((step) => eventsOf(step.events, 'damage')[0]!.parts[0]!.total);
    expect(smiting).toBe(plain! + 2);
    // A 20: 7 more against anything, 14 against a Construct, and the armor (33 Hit Points) is left with fewer than 25.
    const crushed = act(against(lira, 'ogre'), hit('lira', 'm1', 'mace-of-smiting'), d20s([20]));
    expect(eventsOf(crushed.events, 'damage').map((event) => event.rolled)).toContain(7);
    const broken = act(against(lira, 'animated-armor'), hit('lira', 'm1', 'mace-of-smiting'), d20s([20]));
    expect(eventsOf(broken.events, 'damage').map((event) => event.rolled)).toContain(14);
    expect(broken.encounter.combatants.m1!.dead).toBe(true);
    // The same blow leaves a stone golem standing.
    expect(act(against(lira, 'stone-golem'), hit('lira', 'm1', 'mace-of-smiting'), d20s([20])).encounter.combatants.m1!.dead).toBeFalsy();
    expect(bagged(lira, 'mace-of-smiting').magic!.summary[0]).toBe('Attack and damage rolls +1, +3 against a Construct');
  });

  it('is a blade of light when it is a Sun Blade: Radiant damage, Finesse, and more against the Undead', () => {
    const blade = one('sun-blade');
    expect(parts(blow('lira', blade, 'skeleton', [15]))).toEqual([expect.stringMatching(/^Sun Blade 1d8\+\d+ radiant$/), 'Sun Blade 1d8 radiant']);
    // A Rogue is trained with what has Finesse, and strikes with Dexterity.
    const doran = carrying('doran', 5, blade);
    const held = () => characterView(doran, content).attacks.find((attack) => attack.weapon === 'sun-blade')!;
    expect(held()).toMatchObject({ proficient: false, ability: 'str', damageType: 'slashing' });
    attune(doran, 'sun-blade', true, content);
    expect(held()).toMatchObject({ proficient: true, ability: 'dex', damageType: 'radiant' });
    expect(bagged(doran, 'sun-blade').magic!.summary).toEqual(['Attack and damage rolls +2', 'Deals Radiant damage', 'Finesse', 'On a hit against an Undead: 1d8 Radiant damage more']);
  });

  it('is thrown when it is a Dwarven Thrower, hits harder from afar, and binds to a Dwarf or to the wearer of the belt', () => {
    const hammer = one('dwarven-thrower');
    const lira = carrying('lira', 5, hammer, one('belt-of-dwarvenkind'));
    expect(() => attune(lira, 'dwarven-thrower', true, content)).toThrow('Dwarven Thrower binds only to a Dwarf, or to someone attuned to a Belt of Dwarvenkind');
    expect(bagged(lira, 'dwarven-thrower').magic!.attunement).toBe('barred');
    wear(lira, 'belt-of-dwarvenkind', true, content);
    attune(lira, 'belt-of-dwarvenkind', true, content);
    expect(bagged(lira, 'dwarven-thrower').magic!.attunement).toBe('open');
    attune(lira, 'dwarven-thrower', true, content);
    const korg = armed('korg', 5, hammer);
    expect(weaponOf('dwarven-thrower', content)).toMatchObject({ base: 'warhammer', properties: expect.arrayContaining(['versatile', 'thrown']), range: { normal: 20, long: 60 } });
    // In the hand it is a Warhammer +3; thrown at a Giant it deals 2d8 Force damage more, at anything else 1d8.
    expect(parts(act(against(korg, 'ogre'), hit('korg', 'm1', 'dwarven-thrower'), d20s([15])))).toHaveLength(1);
    const thrown = (index: string) => parts(act(against(korg, index, 'far'), hit('korg', 'm1', 'dwarven-thrower', { thrown: true }), d20s([15, 15])))[1];
    expect(thrown('ogre')).toBe('Dwarven Thrower 2d8 force');
    expect(thrown('skeleton')).toBe('Dwarven Thrower 1d8 force');
    // It comes back: the hammer is still in the fight after the throw.
    const after = act(against(korg, 'ogre', 'far'), hit('korg', 'm1', 'dwarven-thrower', { thrown: true }), d20s([15, 15])).encounter;
    expect(after.combatants.korg!.weapons!.find((carried) => carried.def.index === 'dwarven-thrower')!.count).toBe(1);
  });

  it('does on a 20 what a sword of legend does: steals life, or takes a head', () => {
    const stealer: InventoryItem = { index: 'sword-of-life-stealing', base: 'longsword', count: 1 };
    const drained = blow('lira', stealer, 'ogre', [20]);
    expect(eventsOf(drained.events, 'damage')[1]).toMatchObject({ rolled: 15, parts: [{ type: 'necrotic' }] });
    expect(drained.encounter.combatants.lira!.tempHp).toBe(15);
    // Nothing on a 19, and nothing to take from the Undead.
    expect(eventsOf(blow('lira', stealer, 'ogre', [19]).events, 'damage')).toHaveLength(1);
    expect(blow('lira', stealer, 'wight', [20]).encounter.combatants.lira!.tempHp).toBe(0);

    const vorpal: InventoryItem = { index: 'vorpal-sword', base: 'longsword', count: 1 };
    expect(blow('lira', vorpal, 'ogre', [20]).encounter.combatants.m1).toMatchObject({ dead: true, hp: 0 });
    expect(blow('lira', vorpal, 'ogre', [19]).encounter.combatants.m1!.dead).toBeFalsy();
    // An Ooze has no head to lose: 30 Slashing damage more, which this one is immune to.
    const pudding = blow('lira', vorpal, 'black-pudding', [20]);
    expect(eventsOf(pudding.events, 'damage')[1]).toMatchObject({ rolled: 30 });
    expect(pudding.encounter.combatants.m1).toMatchObject({ hp: 68 });
    // Legendary Resistance keeps a head on: a use is gone and the 30 more is taken.
    const dragon = blow('lira', vorpal, 'adult-red-dragon', [20]);
    expect(dragon.encounter.combatants.m1!.resources!['legendary-resistance']).toBe(2);
    expect(dragon.encounter.combatants.m1!.dead).toBeFalsy();
    expect(eventsOf(dragon.events, 'damage')[1]).toMatchObject({ rolled: 30, amount: 30 });
    // Resistance to Slashing damage does not lessen what it deals.
    const ghost = eventsOf(blow('lira', vorpal, 'ghost', [15]).events, 'damage')[0]!;
    expect(ghost.amount).toBe(ghost.rolled);
    const dulled = eventsOf(blow('lira', SWORD, 'ghost', [15]).events, 'damage')[0]!;
    expect(dulled.amount).toBeLessThan(dulled.rolled);
  });

  it('leaves a wound that will not close when it is a Sword of Wounding, until the creature shakes it off', () => {
    const sword: InventoryItem = { index: 'sword-of-wounding', base: 'longsword', count: 1 };
    const wounded = blow('lira', sword, 'ogre', [15, 3]);
    expect(parts(wounded)[1]).toBe('Sword of Wounding (Longsword) 2d6 necrotic');
    expect(saveOf(wounded)).toMatchObject({ ability: 'con', dc: 15, success: false });
    const mark = wounded.encounter.combatants.m1!.effects.find((effect) => effect.id === 'no-healing')!;
    expect(mark).toMatchObject({ sourceId: 'lira', save: { ability: 'con', dc: 15 } });
    expect(mark.until).toBeUndefined();
    expect(blow('lira', sword, 'ogre', [15, 19]).encounter.combatants.m1!.effects.map((effect) => effect.id)).not.toContain('no-healing');
  });

  it('deals the damage that hurts most when it can deal two kinds, and is of another kind altogether when it is made of energy', () => {
    const javelin = one('javelin-of-lightning');
    expect(parts(blow('lira', javelin, 'ogre', [15]))[0]).toMatch(/piercing$/);
    // A swarm of bats shrugs off what pierces.
    expect(parts(blow('lira', javelin, 'swarm-of-bats', [15]))[0]).toMatch(/lightning$/);
    const nira = armed('nira', 5, { index: 'energy-bow', base: 'longbow', count: 1 });
    expect(characterView(nira, content).attacks.find((attack) => attack.weapon === 'energy-bow:longbow')).toMatchObject({ damageType: 'force' });
    expect(bagged(nira, 'energy-bow:longbow').magic!.summary).toEqual(['Attack and damage rolls +1', 'Deals Force damage']);
    expect(bagged(carrying('lira', 5, javelin), 'javelin-of-lightning').magic!.summary).toEqual([
      'Deals Piercing or Lightning damage',
      'Action (once a day): a 120-foot Line, Dexterity save DC 13 or 4d6 Lightning damage (half the damage on a success)',
    ]);
  });

  it('is more than a hit for some: a cold blade against fire, a club that lends strength, a weapon that warns', () => {
    const brand = armed('lira', 5, { index: 'frost-brand', base: 'longsword', count: 1 });
    expect(sheetOf(brand, content).resistances).toContain('fire');
    const club = carrying('tavi', 5, one('thunderous-greatclub'));
    attune(club, 'thunderous-greatclub', true, content);
    expect(sheetOf(club, content).abilities.str).toBe(20);
    const warned = armed('lira', 5, { index: 'weapon-of-warning', base: 'longsword', count: 1 });
    expect(edgesFor(gearModifiers(warned, content), { on: 'initiative' }).advantage).toEqual(['Longsword of Warning']);
    // Its bond is what makes it warn; the sword itself is a Longsword either way.
    expect(weaponOf({ index: 'weapon-of-warning', base: 'longsword' }, content)).toMatchObject({ base: 'longsword', damageDice: '1d8' });
    const avenger = carrying('aldric', 5, { index: 'holy-avenger', base: 'longsword', count: 1 });
    attune(avenger, 'holy-avenger:longsword', true, content);
    expect(edgesFor(gearModifiers(avenger, content), { on: 'save', ability: 'wis', magic: true }).advantage).toEqual(['Holy Avenger (Longsword)']);
    expect(parts(act(against(avenger, 'imp'), hit('aldric', 'm1', 'holy-avenger:longsword'), d20s([15])))).toContain('Holy Avenger (Longsword) 2d10 radiant');
  });
});

describe('charges, and the spells cast from a magic item', () => {
  const facing = (character: Character, index = 'ogre') => turnOf(arena([characterCombatant(character, content, 'near'), monster(index, 'o1', 'near')]), character.id);
  const fromItems = (character: Character, index = 'ogre') => turnOptions(facing(character, index), character.id).itemSpells ?? [];
  const WAND = 'wand-of-fireballs';

  it('casts from a wand at the level its charges pay for, against the wand\'s own DC, and spends no slot', () => {
    const tavi = holding('tavi', 5, WAND);
    const enc = facing(tavi);
    const slots = [...enc.combatants.tavi!.slots!];
    expect(fromItems(tavi)).toEqual([
      expect.objectContaining({
        spell: 'fireball',
        level: 3,
        slotLevels: [3, 4, 5],
        free: false,
        from: { key: WAND, name: 'Wand of Fireballs', level: 3, charges: { left: 7, cost: 1 } },
        rolls: expect.objectContaining({ 5: { save: { ability: 'dex', dc: 15, half: true }, damage: [{ dice: '10d6', type: 'fire' }] } }),
      }),
    ]);
    // The wizard's own Fireball is in the list of their spells as before, against their own DC.
    const own = turnOptions(enc, 'tavi').spells.find((spell) => spell.spell === 'fireball')!;
    expect(own.from).toBeUndefined();
    expect(own.rolls![3]!.save!.dc).toBe(tavi.build.level === 5 ? sheetOf(tavi, content).spellcasting!.saveDc : 0);
    const blast = act(enc, cast('tavi', 'fireball', { from: WAND, slotLevel: 5, targets: ['o1'] }), d20s([3], 2));
    expect(eventsOf(blast.events, 'spell')[0]).toMatchObject({ spell: 'fireball', slotLevel: 0, item: { name: 'Wand of Fireballs', level: 5, charges: 3 } });
    expect(saveOf(blast)).toMatchObject({ dc: 15, success: false });
    expect(eventsOf(blast.events, 'damage')[0]!.parts[0]).toMatchObject({ dice: '10d6', type: 'fire' });
    expect(blast.encounter.combatants.tavi!.slots).toEqual(slots);
    expect(blast.encounter.combatants.tavi!.resources).toMatchObject({ 'charges:wand-of-fireballs': 4 });
    // Without a level named it is the wand's own: one charge.
    const plain = act(enc, cast('tavi', 'fireball', { from: WAND, targets: ['o1'] }), d20s([3], 2));
    expect(eventsOf(plain.events, 'spell')[0]!.item).toEqual({ name: 'Wand of Fireballs', level: 3, charges: 1 });
    expect(eventsOf(plain.events, 'damage')[0]!.parts[0]!.dice).toBe('8d6');
  });

  it('offers only what its charges still pay for, and nothing when they are gone', () => {
    const tavi = holding('tavi', 5, WAND);
    tavi.resourcesUsed['charges:wand-of-fireballs'] = 5;
    expect(fromItems(tavi)[0]).toMatchObject({ slotLevels: [3, 4], from: { charges: { left: 2, cost: 1 } } });
    const enc = facing(tavi);
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: WAND, slotLevel: 5, targets: ['o1'] })))).toBe('no-charges');
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: WAND, slotLevel: 6, targets: ['o1'] })))).toBe('invalid-level');
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: WAND, slotLevel: 2, targets: ['o1'] })))).toBe('invalid-level');
    expect(code(() => act(enc, cast('tavi', 'web', { from: WAND, targets: ['o1'] })))).toBe('unknown-spell');
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: 'wand-of-web', targets: ['o1'] })))).toBe('unknown-spell');
    // Metamagic and the like are the caster's own: an item takes none of it.
    expect(code(() => act(enc, cast('tavi', 'fireball', { from: WAND, targets: ['o1'], metamagic: ['empowered-spell'] })))).toBe('invalid-metamagic');
    tavi.resourcesUsed['charges:wand-of-fireballs'] = 7;
    expect(fromItems(tavi)).toEqual([]);
    expect(code(() => act(facing(tavi), cast('tavi', 'fireball', { from: WAND, targets: ['o1'] })))).toBe('no-charges');
  });

  it('keeps what it spent after the fight, and gets dice of it back at dawn', () => {
    const tavi = holding('tavi', 5, WAND);
    const blast = act(facing(tavi), cast('tavi', 'fireball', { from: WAND, slotLevel: 5, targets: ['o1'] }), d20s([3], 2));
    const after = applyCombatant(tavi, blast.encounter.combatants.tavi!);
    expect(after.resourcesUsed['charges:wand-of-fireballs']).toBe(3);
    expect(characterView(after, content).charges).toEqual({ [WAND]: { left: 4, max: 7 } });
    // A Short Rest is no dawn.
    expect(shortRest(after, content, fixedRng([])).character.resourcesUsed['charges:wand-of-fireballs']).toBe(3);
    // 1d6 + 1 with a 1: two charges; then a 6 where only one is missing.
    const dawn = longRest(after, content, fixedRng([1]));
    expect(dawn.recharged).toEqual({ 'Wand of Fireballs': 2 });
    expect(characterView(dawn.character, content).charges).toEqual({ [WAND]: { left: 6, max: 7 } });
    const next = longRest(dawn.character, content, fixedRng([6]));
    expect(next.recharged).toEqual({ 'Wand of Fireballs': 1 });
    expect(next.character.resourcesUsed['charges:wand-of-fireballs'] ?? 0).toBe(0);
    // A full wand asks for no dice.
    expect(longRest(next.character, content, fixedRng([])).recharged).toBeUndefined();
  });

  it('casts nothing for a hand it is not bound to, and its charges are its own all the same', () => {
    const tavi = holding('tavi', 5, WAND);
    tavi.resourcesUsed['charges:wand-of-fireballs'] = 3;
    attune(tavi, WAND, false, content);
    expect(sheetOf(tavi, content).gearSpells).toBeUndefined();
    expect(turnOptions(facing(tavi), 'tavi').itemSpells).toBeUndefined();
    expect(characterView(tavi, content).charges).toEqual({ [WAND]: { left: 4, max: 7 } });
    expect(longRest(tavi, content, fixedRng([2])).recharged).toEqual({ 'Wand of Fireballs': 3 });
    // A Barbarian cannot bind a wand that asks for a spellcaster; a character without magic items has none of these lists.
    expect(() => attune(carrying('korg', 5, one(WAND)), WAND, true, content)).toThrow('spell');
    const plain = characterView(hero('tavi', 5), content);
    expect(plain.charges).toBeUndefined();
    expect(plain.sheet.gearSpells).toBeUndefined();
    expect(plain.sheet.gearUses).toBeUndefined();
  });

  it('goes with the item to its next owner', () => {
    const tavi = holding('tavi', 5, WAND);
    tavi.resourcesUsed['charges:wand-of-fireballs'] = 3;
    const maren = hero('maren', 5);
    // While the wand is still in the bag, nothing moves.
    passUses(tavi, maren, WAND);
    expect(maren.resourcesUsed['charges:wand-of-fireballs']).toBeUndefined();
    tavi.inventory = tavi.inventory.filter((item) => item.index !== WAND);
    addItems(maren.inventory, [one(WAND)]);
    passUses(tavi, maren, WAND);
    settleGear(tavi, content);
    expect(tavi.resourcesUsed['charges:wand-of-fireballs']).toBeUndefined();
    expect(characterView(maren, content).charges).toEqual({ [WAND]: { left: 4, max: 7 } });
    // Thrown away rather than handed over, what it had spent is forgotten with it.
    maren.inventory = maren.inventory.filter((item) => item.index !== WAND);
    settleGear(maren, content);
    expect(maren.resourcesUsed['charges:wand-of-fireballs']).toBeUndefined();
  });

  it('casts once a day with the item\'s own attack bonus, for someone who casts no spells too', () => {
    const korg = holding('korg', 5, 'circlet-of-blasting');
    expect(sheetOf(korg, content).spellcasting).toBeUndefined();
    expect(fromItems(korg)).toEqual([
      expect.objectContaining({ spell: 'scorching-ray', level: 2, slotLevels: [], free: true, from: { key: 'circlet-of-blasting', name: 'Circlet of Blasting', level: 2, daily: { left: 1 } }, rolls: { 0: { attack: 5, damage: [{ dice: '2d6', type: 'fire' }] } } }),
    ]);
    const rays = act(facing(korg), cast('korg', 'scorching-ray', { from: 'circlet-of-blasting', targets: ['o1', 'o1', 'o1'] }), d20s([10, 11, 12], 3));
    expect(eventsOf(rays.events, 'attack').map((attack) => attack.roll.total)).toEqual([15, 16, 17]);
    expect(eventsOf(rays.events, 'spell')[0]!.item).toEqual({ name: 'Circlet of Blasting', level: 2, charges: 0 });
    const after = applyCombatant(korg, rays.encounter.combatants.korg!);
    expect(fromItems(after)).toEqual([]);
    expect(code(() => act(facing(after), cast('korg', 'scorching-ray', { from: 'circlet-of-blasting', targets: ['o1'] })))).toBe('no-charges');
    // The dawn gives the day's casting back, without a word about charges.
    const dawn = longRest(after, content, fixedRng([]));
    expect(dawn.recharged).toBeUndefined();
    expect(fromItems(dawn.character)).toHaveLength(1);
    expect(bagged(korg, 'circlet-of-blasting').magic!.summary).toEqual(['Casts Scorching Ray (once a day, +5 to hit)']);
  });

  it('casts as often as its bearer likes where it has no count, and on the bearer alone where it says so', () => {
    const lira = holding('lira', 5, 'boots-of-levitation');
    const [levitate] = fromItems(lira);
    expect(levitate).toMatchObject({ spell: 'levitate', free: true, slotLevels: [], target: { type: 'self' }, targets: ['lira'], from: { key: 'boots-of-levitation', name: 'Boots of Levitation', level: 2 } });
    expect(code(() => act(facing(lira), cast('lira', 'levitate', { from: 'boots-of-levitation', targets: ['o1'] })))).toBe('invalid-target');
    const up = act(facing(lira), cast('lira', 'levitate', { from: 'boots-of-levitation' }));
    expect(eventsOf(up.events, 'spell')[0]).toMatchObject({ targets: ['lira'], item: { name: 'Boots of Levitation', level: 2, charges: 0 } });
    expect(fromItems(applyCombatant(lira, up.encounter.combatants.lira!))).toHaveLength(1);
    // Off the feet, the boots cast nothing.
    wear(lira, 'boots-of-levitation', false, content);
    expect(fromItems(lira)).toEqual([]);
  });

  it('heals from a staff with the healer\'s own modifier, a charge a level, and casts some spells at a level of the staff\'s choosing', () => {
    const maren = holding('maren', 5, 'staff-of-healing');
    const wis = sheetOf(maren, content).abilityModifiers.wis;
    const [cure, restore, mass] = fromItems(maren);
    expect(cure).toMatchObject({ spell: 'cure-wounds', level: 1, slotLevels: [1, 2, 3, 4], from: { charges: { left: 10, cost: 1 } } });
    expect(cure!.rolls![4]!.healing).toBe(`8d8${wis >= 0 ? '+' : ''}${wis}`);
    expect(restore).toMatchObject({ spell: 'lesser-restoration', slotLevels: [], free: true, from: { level: 2, charges: { left: 10, cost: 2 } } });
    expect(mass).toMatchObject({ spell: 'mass-cure-wounds', from: { level: 5, charges: { cost: 5 } } });
    const enc = facing(maren);
    enc.combatants.maren!.hp = 1;
    const healed = act(enc, cast('maren', 'cure-wounds', { from: 'staff-of-healing', slotLevel: 4, targets: ['maren'] }), d20s([], 1));
    expect(eventsOf(healed.events, 'spell')[0]!.item).toEqual({ name: 'Staff of Healing', level: 4, charges: 4 });
    expect(eventsOf(healed.events, 'heal')[0]!.amount).toBe(8 + wis);
    expect(healed.encounter.combatants.maren!.resources).toMatchObject({ 'charges:staff-of-healing': 6 });
    // A Staff of Power casts its Fireball at level 5 for five charges, against the wielder's own DC.
    const tavi = holding('tavi', 9, 'staff-of-power');
    const fireball = fromItems(tavi).find((spell) => spell.spell === 'fireball')!;
    expect(fireball).toMatchObject({ level: 5, slotLevels: [], free: true, from: { level: 5, charges: { left: 20, cost: 5 } } });
    expect(fireball.rolls![0]).toMatchObject({ save: { dc: sheetOf(tavi, content).spellcasting!.saveDc }, damage: [{ dice: '10d6', type: 'fire' }] });
    expect(bagged(tavi, 'staff-of-power').magic!.summary).toEqual(expect.arrayContaining(['20 charges, 2d8+4 back at dawn', 'Casts Fireball (level 5, 5 charges)', 'Casts Magic Missile (1 charge)']));
  });

  it('is stopped by what stops a spell: a raging Barbarian casts nothing from a circlet', () => {
    const korg = holding('korg', 5, 'circlet-of-blasting');
    const enc = facing(korg);
    expect(turnOptions(enc, 'korg').itemSpells).toHaveLength(1);
    const raging = act(enc, use('korg', 'rage')).encounter;
    expect(turnOptions(turnOf(raging, 'korg'), 'korg').itemSpells).toBeUndefined();
  });

  it('is offered outside a fight too, apart from the caster\'s own spells', () => {
    const maren = holding('maren', 5, 'staff-of-healing', 'helm-of-comprehending-languages');
    maren.hp = 1;
    const [view] = withUsesOutside([characterView(maren, content)], [maren], content);
    expect(view!.itemCasts!.map((entry) => `${entry.spell} from ${entry.from!.key}`)).toEqual([
      'cure-wounds from staff-of-healing',
      'lesser-restoration from staff-of-healing',
      'mass-cure-wounds from staff-of-healing',
      'comprehend-languages from helm-of-comprehending-languages',
    ]);
    expect(view!.itemCasts![0]).toMatchObject({ slotLevels: [1, 2, 3, 4], targets: { useful: ['maren'] }, from: { charges: { left: 10, cost: 1 } } });
    expect(view!.casts!.every((entry) => entry.from === undefined)).toBe(true);
    expect(view!.charges).toEqual({ 'staff-of-healing': { left: 10, max: 10 } });
  });
});

describe('what a magic item does by itself while it is worn', () => {
  const summary = (index: string): string[] => bagged(holding('lira', 5, index), index).magic!.summary!;

  it('shows the wearer of a Cloak of Displacement a step aside, until something lands and while it can move', () => {
    const lira = holding('lira', 5, 'cloak-of-displacement');
    const enc = turnOf(arena([characterCombatant(lira, content, 'near'), monster('ogre', 'o1', 'near')]), 'o1');
    const swing = (from: Encounter, faces: number[]) => act(from, hit('o1', 'lira', 'Greatclub'), d20s(faces, 2));
    // Two d20s, and the lower counts: a 19 and a 3 miss.
    const first = swing(enc, [19, 3]);
    expect(eventsOf(first.events, 'attack')[0]!.roll).toMatchObject({ mode: 'disadvantage', natural: 3, disadvantage: ['Cloak of Displacement'] });
    // Both high: the blow lands, and the cloak is found out until her next turn.
    const landed = swing(enc, [19, 18]);
    expect(eventsOf(landed.events, 'damage')).toHaveLength(1);
    expect(landed.encounter.combatants.lira!.effects.map((state) => state.id)).toContain('displacement-down');
    landed.encounter.combatants.o1!.turn.actions = 1;
    expect(eventsOf(swing(landed.encounter, [12]).events, 'attack')[0]!.roll).toMatchObject({ mode: 'normal', natural: 12 });
    const hers = act(landed.encounter, { type: 'end_turn', actorId: 'o1' }, d20s([], 2)).encounter;
    expect(hers.combatants.lira!.effects.map((state) => state.id)).not.toContain('displacement-down');
    // One who cannot move shows where she is.
    enc.combatants.lira!.conditions.push({ id: 'restrained', source: 'net' });
    expect(eventsOf(swing(enc, [12, 3]).events, 'attack')[0]!.roll.disadvantage ?? []).not.toContain('Cloak of Displacement');
    expect(summary('cloak-of-displacement')).toEqual(['Disadvantage on attack rolls against you until you take damage; it returns at the start of your next turn']);
  });

  it('lets nothing hold the wearer of a Ring of Free Action, and Difficult Terrain costs it nothing', () => {
    const lira = holding('lira', 5, 'ring-of-free-action');
    const enc = turnOf(arena([characterCombatant(lira, content, 'near'), foe(hero('maren', 5), 'near')]), 'maren');
    const held = act(enc, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([2], 2));
    expect(saveOf(held).success).toBe(false);
    expect(held.encounter.combatants.lira!.conditions.map((state) => state.id)).not.toContain('paralyzed');
    // Without the ring she stands frozen.
    const bare = turnOf(arena([characterCombatant(hero('lira', 5), content, 'near'), foe(hero('maren', 5), 'near')]), 'maren');
    expect(act(bare, cast('maren', 'hold-person', { targets: ['lira'] }), d20s([2], 2)).encounter.combatants.lira!.conditions.map((state) => state.id)).toContain('paralyzed');
    // Two squares of rough ground ahead: around the first and through the second without the ring, straight through with it.
    const rough = (character: Character) => {
      const board = terrain([[4, 6, '~'], [5, 6, '~']]);
      return turnOptions(turnOf(field([on(characterCombatant(character, content, 'near'), 3, 6), on(monster('ogre', 'o1', 'far'), 12, 6)], board), 'lira'), 'lira').steps!.find(([x, y]) => x === 5 && y === 6)![2];
    };
    expect([rough(hero('lira', 5)), rough(lira)]).toEqual([15, 10]);
  });

  it('sets the wearer of a Ring of Feather Falling down unhurt', () => {
    // A Thunderwave throws her off the terrace: 10 feet down, and no damage of the fall.
    const fallen = (character: Character) => {
      const enc = field([on(foe(hero('yaren', 5)), 8, 6), on(characterCombatant(character, content, 'near'), 7, 6)], hill());
      return act(enc, cast('yaren', 'thunderwave', { slotLevel: 1, toward: { x: 5, y: 6.5 } }), d20s([2], 6));
    };
    const soft = fallen(holding('lira', 5, 'ring-of-feather-falling'));
    expect(eventsOf(soft.events, 'fall').map((event) => event.feet)).toEqual([10]);
    expect(eventsOf(soft.events, 'damage').map((event) => event.source)).toEqual(['Thunderwave']);
    expect(soft.encounter.combatants.lira!.conditions).toEqual([]);
    const hard = fallen(hero('lira', 5));
    expect(eventsOf(hard.events, 'damage').map((event) => event.source)).toEqual(['Thunderwave', 'Fall']);
  });

  it('keeps the wearer of a Periapt of Wound Closure from failing a Death Saving Throw, and doubles a Hit Point Die', () => {
    const doran = holding('doran', 3, 'periapt-of-wound-closure');
    const bare = hero('doran', 3);
    // A goblin's blow takes the last Hit Point; the turn after it starts with the roll: a 4.
    const down = (character: Character) => {
      const enc = arena([monster('goblin-warrior', 'g1', 'near'), characterCombatant({ ...character, hp: 1 }, content, 'near'), characterCombatant(hero('maren'), content, 'near')]);
      const blow = act(enc, { type: 'attack', actorId: 'g1', targetId: 'doran', weapon: 'Scimitar' }, [15, 3]);
      return eventsOf(act(blow.encounter, { type: 'end_turn', actorId: 'g1' }, [4]).events, 'death_save')[0]!;
    };
    expect(down(doran)).toMatchObject({ natural: 10, result: 'success', successes: 1, failures: 0 });
    expect(down(bare)).toMatchObject({ natural: 4, result: 'failure', failures: 1 });
    // One Hit Point Die: a 4 on the die and Constitution, twice.
    doran.hp = 1;
    bare.hp = 1;
    const [boosted, plain] = [doran, bare].map((character) => shortRest(character, content, fixedRng([4]), { hitDice: 1 }).hitDiceRolls[0]!);
    expect(boosted).toBe(plain! * 2);
  });

  it('takes 2d8 off Cold damage with a Ring of Warmth, before anything halves it', () => {
    const lira = holding('lira', 5, 'ring-of-warmth');
    const enc = turnOf(arena([characterCombatant(lira, content, 'near'), foe(hero('tavi', 5), 'near')]), 'tavi');
    // Ray of Frost: 2d8 (8, 6) on a hit, less the ring's 2d8 (3, 2).
    const frost = act(enc, cast('tavi', 'ray-of-frost', { targets: ['lira'] }), fixedRng([15, 8, 6, 3, 2]));
    expect(eventsOf(frost.events, 'damage')[0]).toMatchObject({ targetId: 'lira', rolled: 14, amount: 9, adjustments: ['reduced'] });
    // Fire is none of its business.
    const fire = act(enc, cast('tavi', 'fire-bolt', { targets: ['lira'] }), fixedRng([15, 8, 6]));
    expect(eventsOf(fire.events, 'damage')[0]).toMatchObject({ amount: 14, adjustments: [] });
    expect(summary('ring-of-warmth')).toEqual(['Cold damage you take is lowered by 2d8']);
  });

  it('mends the wearer of a Ring of Regeneration through a Short Rest', () => {
    const korg = holding('korg', 5, 'ring-of-regeneration');
    korg.hp = 5;
    // Six d6 for the hour: all threes.
    expect(shortRest(korg, content, fixedRng(Array<number>(6).fill(3))).character.hp).toBe(23);
    expect(summary('ring-of-regeneration')).toEqual(['6d6 Hit Points back over a Short Rest']);
  });

  it('is in the sheet where it is a sense, a skill or a pace', () => {
    expect(sheetOf(holding('doran', 3, 'goggles-of-night'), content).darkvision).toBe(sheetOf(hero('doran', 3), content).darkvision + 60);
    expect(summary('goggles-of-night')).toEqual(['Darkvision +60 ft.']);
    const thief = holding('lira', 5, 'gloves-of-thievery');
    const check = (character: Character) => characterCheck(character, content, { skill: 'sleight-of-hand', dc: 10 }, fixedRng([10])).total;
    expect(check(thief)).toBe(check(hero('lira', 5)) + 5);
    expect(edgesFor(gearModifiers(holding('lira', 5, 'cloak-of-the-bat'), content), { on: 'check', ability: 'dex', skill: 'stealth' }).advantage).toEqual(['Cloak of the Bat']);
    expect(edgesFor(gearModifiers(holding('lira', 5, 'necklace-of-adaptation'), content), { on: 'save', ability: 'con', against: ['poisoned'] }).advantage).toEqual(['Necklace of Adaptation']);
    // Plate on a Wizard: 10 feet slower, unless the boots stride on.
    const plate: InventoryItem = { index: 'plate-armor', count: 1 };
    const slow = carrying('tavi', 5, plate);
    slow.equipped.armor = 'plate-armor';
    const striding = holding('tavi', 5, 'boots-of-striding-and-springing');
    addItems(striding.inventory, [plate]);
    striding.equipped.armor = 'plate-armor';
    expect([characterView(slow, content).speed, characterView(striding, content).speed]).toEqual([20, 30]);
    expect(characterCombatant(striding, content, 'near').speed).toBe(30);
  });

  it('throws the beads of a Necklace of Fireballs, more of them for a bigger blast, and none of them comes back', () => {
    const korg = holding('korg', 5, 'necklace-of-fireballs');
    const enc = turnOf(arena([characterCombatant(korg, content, 'near'), monster('ogre', 'o1', 'far')]), 'korg');
    expect(turnOptions(enc, 'korg').itemSpells).toMatchObject([{ spell: 'fireball', slotLevels: [3, 4, 5, 6, 7], from: { name: 'Necklace of Fireballs', charges: { left: 6, cost: 1 } } }]);
    const blast = act(enc, cast('korg', 'fireball', { from: 'necklace-of-fireballs', slotLevel: 7, targets: ['o1'] }), d20s([3], 2));
    expect(saveOf(blast).dc).toBe(15);
    expect(eventsOf(blast.events, 'damage')[0]!.parts[0]!.dice).toBe('12d6');
    // The beads add damage, not levels, and fly no farther than a throw: a Wand of Fireballs does both the spell's own way.
    expect(eventsOf(blast.events, 'spell')[0]!.item).toEqual({ name: 'Necklace of Fireballs', level: 3, charges: 5 });
    expect(turnOptions(enc, 'korg').itemSpells).toMatchObject([{ level: 3, range: 60, from: { level: 3, sameLevel: true } }]);
    const tavi = holding('tavi', 5, 'wand-of-fireballs');
    const wand = turnOf(arena([characterCombatant(tavi, content, 'near'), monster('ogre', 'o1', 'far')]), 'tavi');
    expect(turnOptions(wand, 'tavi').itemSpells).toMatchObject([{ range: 150 }]);
    expect(eventsOf(act(wand, cast('tavi', 'fireball', { from: 'wand-of-fireballs', slotLevel: 5, targets: ['o1'] }), d20s([3], 2)).events, 'spell')[0]!.item).toMatchObject({ level: 5, charges: 3 });
    const after = applyCombatant(korg, blast.encounter.combatants.korg!);
    expect(after.resourcesUsed['charges:necklace-of-fireballs']).toBe(5);
    expect(longRest(after, content, fixedRng([6])).character.resourcesUsed['charges:necklace-of-fireballs']).toBe(5);
  });
});

describe('what a magic item does when its holder uses it', () => {
  const using = (actorId: string, item: string, extra: Partial<Extract<CombatCommand, { type: 'item' }>> = {}): CombatCommand => ({ type: 'item', actorId, item, ...extra });
  const powers = (enc: Encounter, id: string) => turnOptions(enc, id).powers ?? [];
  const facing = (character: Character, index = 'ogre') => turnOf(arena([characterCombatant(character, content, 'near'), monster(index, 'o1', 'near')]), character.id);
  const states = (enc: Encounter, id: string): string[] => enc.combatants[id]!.conditions.map((state) => state.id);

  it('gives wings once a day, for an action: a Fly Speed, and the use comes back with the dawn', () => {
    const korg = holding('korg', 5, 'wings-of-flying');
    const enc = facing(korg);
    expect(powers(enc, 'korg')).toEqual([{ item: 'wings-of-flying', power: 'wings', name: 'Wings of Flying', cost: 'action', daily: { left: 1 } }]);
    const up = act(enc, using('korg', 'wings-of-flying'));
    expect(eventsOf(up.events, 'item')).toEqual([{ type: 'item', combatantId: 'korg', item: 'wings-of-flying', name: 'Wings of Flying', targets: [] }]);
    expect(up.encounter.combatants.korg!.effects).toContainEqual(expect.objectContaining({ id: 'fly', value: 60 }));
    expect(up.encounter.combatants.korg!.turn.actions).toBe(0);
    expect(powers(up.encounter, 'korg')).toEqual([]);
    const after = applyCombatant(korg, up.encounter.combatants.korg!);
    expect(after.resourcesUsed['daily:wings-of-flying:wings']).toBe(1);
    expect(code(() => act(facing(after), using('korg', 'wings-of-flying')))).toBe('no-charges');
    expect(longRest(after, content, fixedRng([])).character.resourcesUsed['daily:wings-of-flying:wings']).toBeUndefined();
    expect(bagged(korg, 'wings-of-flying').magic!.summary).toEqual(['Action (once a day): a Fly Speed of 60 ft.']);
    // Folded in the bag they do nothing.
    expect(powers(facing(carrying('korg', 5, one('wings-of-flying'))), 'korg')).toEqual([]);
  });

  it('pays with charges where the item has them, and doubles the pace of Boots of Speed for a Bonus Action', () => {
    const korg = holding('korg', 5, 'winged-boots');
    const up = act(facing(korg), using('korg', 'winged-boots'));
    expect(up.encounter.combatants.korg!.effects).toContainEqual(expect.objectContaining({ id: 'fly', value: 30 }));
    expect(up.encounter.combatants.korg!.resources).toMatchObject({ 'charges:winged-boots': 3 });
    const swift = holding('korg', 5, 'boots-of-speed');
    const enc = facing(swift);
    const pace = enc.combatants.korg!.turn.movement;
    expect(powers(enc, 'korg')).toMatchObject([{ item: 'boots-of-speed', cost: 'bonus', daily: { left: 1 } }]);
    const fast = act(enc, using('korg', 'boots-of-speed'));
    expect(fast.encounter.combatants.korg!.turn).toMatchObject({ actions: 1, bonusUsed: true });
    // The ogre's turn, and his again: twice the feet.
    const round = act(act(fast.encounter, { type: 'end_turn', actorId: 'korg' }, d20s([], 2)).encounter, { type: 'end_turn', actorId: 'o1' }, d20s([], 2)).encounter;
    expect(round.combatants.korg!.turn.movement).toBe(pace * 2);
    // Walking out of a goblin's reach, its swing comes at Disadvantage.
    const beside = turnOf(field([on(characterCombatant(swift, content, 'near'), 5, 6), on(monster('goblin-warrior', 'g1', 'near'), 6, 6)]), 'korg');
    const away = act(act(beside, using('korg', 'boots-of-speed')).encounter, walkTo('korg', 2, 6), d20s([17, 2]));
    expect(eventsOf(away.events, 'attack')[0]).toMatchObject({ attackerId: 'g1', opportunity: true, roll: { mode: 'disadvantage', disadvantage: ['Boots of Speed'] } });
  });

  it('brings back a spell slot of level 3 or lower with a Pearl of Power: the highest that is spent, in a fight or outside one', () => {
    const tavi = holding('tavi', 7, 'pearl-of-power');
    expect(powers(facing(tavi), 'tavi')).toEqual([]);
    tavi.slotsUsed = [2, 1, 1, 1];
    const enc = facing(tavi);
    const back = act(enc, using('tavi', 'pearl-of-power'));
    expect(eventsOf(back.events, 'item')[0]).toMatchObject({ name: 'Pearl of Power', detail: 'level 3 spell slot' });
    expect(applyCombatant(tavi, back.encounter.combatants.tavi!)).toMatchObject({ slotsUsed: [2, 1, 0, 1], resourcesUsed: { 'daily:pearl-of-power:regain': 1 } });
    // On the road it is in the character's view, and gone from it when no slot of those levels is spent.
    const [view] = withUsesOutside([characterView(tavi, content)], [tavi], content);
    expect(view!.itemPowers).toEqual([{ item: 'pearl-of-power', power: 'regain', name: 'Pearl of Power', cost: 'action', daily: { left: 1 } }]);
    tavi.slotsUsed = [0, 0, 0, 1];
    expect(withUsesOutside([characterView(tavi, content)], [tavi], content)[0]!.itemPowers).toBeUndefined();
  });

  it('hides the wearer of a Ring of Invisibility, and an attack does not show them again', () => {
    const lira = holding('lira', 5, 'ring-of-invisibility');
    const gone = act(facing(lira), using('lira', 'ring-of-invisibility'));
    expect(states(gone.encounter, 'lira')).toEqual(['invisible']);
    gone.encounter.combatants.lira!.turn.actions = 1;
    const stab = act(gone.encounter, hit('lira', 'o1', turnOptions(gone.encounter, 'lira').attacks[0]!.weapon), d20s([12, 9], 3));
    expect(eventsOf(stab.events, 'attack')[0]!.roll.mode).toBe('advantage');
    expect(states(stab.encounter, 'lira')).toEqual(['invisible']);
    expect(powers(stab.encounter, 'lira')).toEqual([]);
    // The cloak does the same for a charge.
    const hooded = act(facing(holding('lira', 5, 'cloak-of-invisibility')), using('lira', 'cloak-of-invisibility'));
    expect(hooded.encounter.combatants.lira!).toMatchObject({ conditions: [{ id: 'invisible', source: 'Cloak of Invisibility' }], resources: { 'charges:cloak-of-invisibility': 2 } });
  });

  it('makes a failed Dexterity save a success with a Ring of Evasion: a Reaction and a charge', () => {
    const lira = holding('lira', 5, 'ring-of-evasion');
    const enc = turnOf(arena([characterCombatant(lira, content, 'near'), foe(hero('tavi', 5), 'near')]), 'tavi');
    const blast = act(enc, cast('tavi', 'fireball', { slotLevel: 3, targets: ['lira'] }), d20s([2], 4));
    expect(eventsOf(blast.events, 'save')).toMatchObject([{ combatantId: 'lira', success: false }, { combatantId: 'lira', success: true, automatic: true }]);
    expect(eventsOf(blast.events, 'feature')).toContainEqual(expect.objectContaining({ combatantId: 'lira', feature: 'Ring of Evasion' }));
    expect(blast.encounter.combatants.lira!).toMatchObject({ reactionUsed: true, resources: { 'charges:ring-of-evasion': 2 } });
    // The Reaction is spent: the next blast is taken as it comes.
    Object.assign(blast.encounter.combatants.tavi!.turn, { actions: 1, slotSpent: false });
    const again = act(blast.encounter, cast('tavi', 'fireball', { slotLevel: 3, targets: ['lira'] }), d20s([2], 4));
    expect(eventsOf(again.events, 'save')).toMatchObject([{ success: false }]);
    expect(bagged(lira, 'ring-of-evasion').magic!.summary).toEqual(['3 charges, 1d3 back at dawn', 'Reaction (1 charge): a failed Dexterity save succeeds instead']);
  });

  it('paralyzes with a Wand of Paralysis for a charge, until the creature shakes it off at the end of one of its turns', () => {
    const tavi = holding('tavi', 5, 'wand-of-paralysis');
    const enc = facing(tavi);
    expect(powers(enc, 'tavi')).toEqual([
      { item: 'wand-of-paralysis', power: 'ray', name: 'Wand of Paralysis', cost: 'action', charges: { left: 7, cost: 1 }, targets: ['o1'], maxTargets: 1, range: 60, rolls: { save: { ability: 'con', dc: 15 } } },
    ]);
    const ray = act(enc, using('tavi', 'wand-of-paralysis', { targets: ['o1'] }), d20s([3], 2));
    expect(saveOf(ray)).toMatchObject({ combatantId: 'o1', ability: 'con', dc: 15, success: false });
    expect(states(ray.encounter, 'o1')).toContain('paralyzed');
    expect(ray.encounter.combatants.tavi!.resources).toMatchObject({ 'charges:wand-of-paralysis': 6 });
    // The ogre's turn ends with the save again: an 18 frees it.
    const freed = act(ray.encounter, { type: 'end_turn', actorId: 'tavi' }, d20s([18], 2));
    expect(states(freed.encounter, 'o1')).not.toContain('paralyzed');
    // One that makes the save is not held, and nobody is named twice.
    expect(states(act(enc, using('tavi', 'wand-of-paralysis', { targetId: 'o1' }), d20s([18], 2)).encounter, 'o1')).not.toContain('paralyzed');
    expect(code(() => act(enc, using('tavi', 'wand-of-paralysis', { targets: ['tavi'] })))).toBe('invalid-target');
    expect(code(() => act(enc, using('tavi', 'wand-of-paralysis')))).toBe('no-target');
  });

  it('frightens the enemies within 30 feet with Pipes of Haunting, and leaves friends alone', () => {
    const maren = holding('maren', 5, 'pipes-of-haunting');
    const enc = field([on(characterCombatant(maren, content, 'near'), 5, 6), on(characterCombatant(hero('lira', 5), content, 'near'), 5, 7), on(monster('ogre', 'o1', 'near'), 7, 6), on(monster('ogre', 'o2', 'far'), 13, 6)]);
    expect(powers(enc, 'maren')).toMatchObject([{ item: 'pipes-of-haunting', name: 'Pipes of Haunting', charges: { left: 3, cost: 1 }, targets: ['o1'], area: { shape: { kind: 'emanation', feet: 30 }, origin: 'self', who: 'enemies' } }]);
    const tune = act(enc, using('maren', 'pipes-of-haunting'), d20s([3], 2));
    expect(eventsOf(tune.events, 'save').map((event) => event.combatantId)).toEqual(['o1']);
    expect(states(tune.encounter, 'o1')).toContain('frightened');
    expect(states(tune.encounter, 'lira')).toEqual([]);
    expect(states(tune.encounter, 'o2')).toEqual([]);
  });

  it('has two words for a Gem of Brightness: a beam for a charge, a flare for five, and the one to say has to be named', () => {
    const korg = holding('korg', 5, 'gem-of-brightness');
    const enc = field([on(characterCombatant(korg, content, 'near'), 5, 6), on(monster('ogre', 'o1', 'near'), 7, 6), on(monster('ogre', 'o2', 'near'), 8, 5)]);
    expect(powers(enc, 'korg').map((option) => [option.power, option.name, option.charges])).toEqual([
      ['beam', 'Gem of Brightness: Blinding beam', { left: 50, cost: 1 }],
      ['flare', 'Gem of Brightness: Blinding flare', { left: 50, cost: 5 }],
    ]);
    expect(code(() => act(enc, using('korg', 'gem-of-brightness', { targets: ['o1'] })))).toBe('unknown-item');
    const beam = act(enc, using('korg', 'gem-of-brightness', { power: 'beam', targets: ['o1'] }), d20s([3], 2));
    expect(states(beam.encounter, 'o1')).toContain('blinded');
    expect(beam.encounter.combatants.korg!.resources).toMatchObject({ 'charges:gem-of-brightness': 49 });
    // The flare is a Cone: laid toward the two ogres, it catches both.
    const flare = act(enc, using('korg', 'gem-of-brightness', { power: 'flare', toward: { x: 9, y: 6 } }), d20s([3, 18], 2));
    expect(eventsOf(flare.events, 'feature')[0]).toMatchObject({ feature: 'Gem of Brightness: Blinding flare', targets: ['o1', 'o2'] });
    expect([states(flare.encounter, 'o1'), states(flare.encounter, 'o2')]).toEqual([['blinded'], []]);
    expect(flare.encounter.combatants.korg!.resources).toMatchObject({ 'charges:gem-of-brightness': 45 });
    // With four charges left there is no flare.
    korg.resourcesUsed['charges:gem-of-brightness'] = 46;
    const low = field([on(characterCombatant(korg, content, 'near'), 5, 6), on(monster('ogre', 'o1', 'near'), 7, 6)]);
    expect(powers(low, 'korg').map((option) => option.power)).toEqual(['beam']);
    expect(code(() => act(low, using('korg', 'gem-of-brightness', { power: 'flare', toward: { x: 9, y: 6 } })))).toBe('no-charges');
  });

  it('blasts a Cone with a Horn of Blasting and a Line with a Javelin of Lightning: half the damage for those who save', () => {
    const korg = holding('korg', 5, 'horn-of-blasting', 'javelin-of-lightning');
    const enc = field([on(characterCombatant(korg, content, 'near'), 5, 6), on(monster('ogre', 'o1', 'near'), 7, 6), on(monster('ogre', 'o2', 'far'), 10, 6)]);
    expect(powers(enc, 'korg')).toMatchObject([
      { item: 'horn-of-blasting', daily: { left: 1 }, targets: ['o1', 'o2'], rolls: { save: { ability: 'con', dc: 15, half: true }, damage: [{ dice: '5d8', type: 'thunder' }] }, area: { shape: { kind: 'cone', feet: 30 } } },
      { item: 'javelin-of-lightning', name: 'Javelin of Lightning', daily: { left: 1 }, rolls: { save: { ability: 'dex', dc: 13, half: true }, damage: [{ dice: '4d6', type: 'lightning' }] }, area: { shape: { kind: 'line', feet: 120 } } },
    ]);
    // 5d8, all fours: 20 for the one that fails, deafened too; 10 for the one that saves.
    const blast = act(enc, using('korg', 'horn-of-blasting', { toward: { x: 10, y: 6.5 } }), d20s([3, 18], 4));
    expect(eventsOf(blast.events, 'damage').map((event) => [event.targetId, event.amount])).toEqual([['o1', 20], ['o2', 10]]);
    expect([states(blast.encounter, 'o1'), states(blast.encounter, 'o2')]).toEqual([['deafened'], []]);
    const bolt = act(enc, using('korg', 'javelin-of-lightning', { toward: { x: 10, y: 6.5 } }), d20s([3, 3], 3));
    expect(eventsOf(bolt.events, 'damage').map((event) => [event.targetId, event.amount, event.parts[0]!.type])).toEqual([['o1', 12, 'lightning'], ['o2', 12, 'lightning']]);
    expect(applyCombatant(korg, bolt.encounter.combatants.korg!).resourcesUsed).toMatchObject({ 'daily:javelin-of-lightning:bolt': 1 });
  });
});

describe('a magic weapon with charges to spend on a hit', () => {
  const STAFF: InventoryItem = { index: 'staff-of-striking', count: 1 };
  const wielding = (id: HeroId, level: number, item: InventoryItem): Character => {
    const character = carrying(id, level, item);
    if (content.magicItem!(item.index)!.attunement) attune(character, itemKey(item), true, content);
    return character;
  };
  const facing = (character: Character, index = 'ogre') => turnOf(arena([characterCombatant(character, content, 'near'), monster(index, 'o1', 'near')]), character.id);
  const option = (enc: Encounter, id: string, weapon: string) => turnOptions(enc, id).attacks.find((attack) => attack.weapon === weapon)!;

  it('adds 1d6 Force damage for each charge a Staff of Striking spends, three at most, and only when it hits', () => {
    const maren = wielding('maren', 5, STAFF);
    const enc = facing(maren);
    expect(option(enc, 'maren', 'staff-of-striking').charges).toEqual({ left: 10, most: 3, each: 1, extra: { dice: '1d6', type: 'force' } });
    const blow = act(enc, hit('maren', 'o1', 'staff-of-striking', { charges: 2 }), d20s([15], 3));
    expect(parts(blow).filter((part) => part.endsWith('force'))).toEqual(['Staff of Striking 1d6 force', 'Staff of Striking 1d6 force']);
    expect(blow.encounter.combatants.maren!.resources).toMatchObject({ 'charges:staff-of-striking': 8 });
    // A miss keeps them; a plain hit takes none.
    expect(act(enc, hit('maren', 'o1', 'staff-of-striking', { charges: 3 }), d20s([2], 3)).encounter.combatants.maren!.resources).toMatchObject({ 'charges:staff-of-striking': 10 });
    const plain = act(enc, hit('maren', 'o1', 'staff-of-striking'), d20s([15], 3));
    expect(parts(plain).some((part) => part.endsWith('force'))).toBe(false);
    expect(plain.encounter.combatants.maren!.resources).toMatchObject({ 'charges:staff-of-striking': 10 });
    // No more than three on a hit, and no more than it has.
    expect(code(() => act(enc, hit('maren', 'o1', 'staff-of-striking', { charges: 4 })))).toBe('no-charges');
    maren.resourcesUsed['charges:staff-of-striking'] = 9;
    const low = facing(maren);
    expect(option(low, 'maren', 'staff-of-striking').charges).toMatchObject({ left: 1, most: 1 });
    expect(code(() => act(low, hit('maren', 'o1', 'staff-of-striking', { charges: 2 })))).toBe('no-charges');
    maren.resourcesUsed['charges:staff-of-striking'] = 10;
    expect(option(facing(maren), 'maren', 'staff-of-striking').charges).toBeUndefined();
    // A weapon without such charges is asked for none.
    expect(code(() => act(facing(hero('maren', 5)), hit('maren', 'o1', 'mace', { charges: 1 })))).toBe('invalid-option');
    expect(bagged(maren, 'staff-of-striking').magic!.summary).toEqual(['Attack and damage rolls +3', 'For 1 charge (up to 3), on a hit: 1d6 Force damage more', '10 charges, 1d6+4 back at dawn']);
  });

  it('withers for a charge with a Staff of Withering: 2d10 Necrotic damage, doubled by a Critical Hit', () => {
    const maren = wielding('maren', 5, { index: 'staff-of-withering', count: 1 });
    const crit = act(facing(maren), hit('maren', 'o1', 'staff-of-withering', { charges: 1 }), d20s([20], 3));
    expect(eventsOf(crit.events, 'damage')[0]!.parts.find((part) => part.type === 'necrotic')).toMatchObject({ label: 'Staff of Withering', dice: '2d10', rolls: [3, 3, 3, 3] });
    expect(crit.encounter.combatants.maren!.resources).toMatchObject({ 'charges:staff-of-withering': 2 });
  });

  it('takes a life on a 20 with a Nine Lives Stealer while it has a charge, and the charge with the life', () => {
    const blade: InventoryItem = { index: 'nine-lives-stealer', base: 'longsword', count: 1 };
    const aldric = wielding('aldric', 5, blade);
    const key = itemKey(blade);
    // A 20, and the ogre fails its save against DC 15: it dies, whatever it had left.
    const slain = act(facing(aldric), hit('aldric', 'o1', key), d20s([20, 3], 2));
    expect(saveOf(slain)).toMatchObject({ combatantId: 'o1', ability: 'con', dc: 15, success: false });
    expect(slain.encounter.combatants.o1!.dead).toBe(true);
    expect(slain.encounter.combatants.aldric!.resources).toMatchObject({ [`charges:${key}`]: 4 });
    // One that makes the save lives, and the blade keeps its charge.
    const saved = act(facing(aldric), hit('aldric', 'o1', key), d20s([20, 19], 2));
    expect(saved.encounter.combatants.o1!.dead).toBe(false);
    expect(saved.encounter.combatants.aldric!.resources).toMatchObject({ [`charges:${key}`]: 5 });
    // With its lives spent it is a +2 sword.
    aldric.resourcesUsed[`charges:${key}`] = 5;
    const spent = act(facing(aldric), hit('aldric', 'o1', key), d20s([20, 3], 2));
    expect(eventsOf(spent.events, 'save')).toEqual([]);
    expect(longRest(aldric, content, fixedRng([6])).character.resourcesUsed[`charges:${key}`]).toBe(5);
  });
});

describe('an item that holds the spells cast into it', () => {
  const RING = 'ring-of-spell-storing';
  const into = (holder?: string) => ({ into: { key: RING, ...(holder ? { holder } : {}) } });
  const atRest = (...party: Character[]): Encounter => partyAtRest(party, content);
  const back = (character: Character, enc: Encounter): Character => applyCombatant(character, enc.combatants[character.id]!);

  it('takes a spell with the slot that casts it and holds five levels of them: the spell does nothing else', () => {
    const tavi = holding('tavi', 5, RING);
    expect(bagged(tavi, RING).magic!.summary).toEqual(['Holds up to 5 levels of spells cast into it, for its wearer to cast']);
    const [before] = withUsesOutside([characterView(tavi, content)], [tavi], content);
    expect(before!.stored).toEqual({ [RING]: { name: 'Ring of Spell Storing', max: 5, room: 5, spells: [] } });
    expect(before!.storing).toEqual([{ holder: 'tavi', key: RING, name: 'Ring of Spell Storing', room: 5, levels: [1, 2, 3] }]);

    const first = act(atRest(tavi), cast('tavi', 'magic-missile', { slotLevel: 2, ...into() }));
    expect(first.events).toEqual([{ type: 'spell', casterId: 'tavi', spell: 'magic-missile', name: 'Magic Missile', slotLevel: 2, targets: [], narrative: false, into: { name: 'Ring of Spell Storing', holder: 'tavi' } }]);
    const kept = back(tavi, first.encounter);
    const sheet = sheetOf(tavi, content);
    expect(kept.slotsUsed).toEqual([0, 1, 0]);
    expect(kept.stored).toEqual({ [RING]: [{ spell: 'magic-missile', level: 2, ability: 'int', mod: sheet.abilityModifiers.int, dc: sheet.spellcasting!.saveDc, attack: sheet.spellcasting!.attackBonus }] });
    const [after] = withUsesOutside([characterView(kept, content)], [kept], content);
    expect(after!.stored![RING]).toMatchObject({ room: 3, spells: [{ spell: 'magic-missile', name: 'Magic Missile', level: 2 }] });
    expect(after!.storing).toMatchObject([{ room: 3, levels: [1, 2, 3] }]);

    // Fireball fills what is left; after that there is room for nothing, and the list says so.
    const full = back(kept, act(atRest(kept), cast('tavi', 'fireball', into())).encounter);
    expect(full.stored![RING]!.map((spell) => [spell.spell, spell.level])).toEqual([['magic-missile', 2], ['fireball', 3]]);
    expect(withUsesOutside([characterView(full, content)], [full], content)[0]!.storing).toBeUndefined();
    expect(code(() => act(atRest(full), cast('tavi', 'magic-missile', into())))).toBe('no-room');
    expect(code(() => act(atRest(kept), cast('tavi', 'burning-hands', { slotLevel: 3, ...into() })))).toBe('no error');
    const tight = back(kept, act(atRest(kept), cast('tavi', 'burning-hands', { slotLevel: 2, ...into() })).encounter);
    expect(code(() => act(atRest(tight), cast('tavi', 'burning-hands', { slotLevel: 2, ...into() })))).toBe('no-room');

    // A cantrip, a spell another item casts and an item that is not there are not for this.
    expect(code(() => act(atRest(tavi), cast('tavi', 'fire-bolt', into())))).toBe('invalid-option');
    expect(code(() => act(atRest(tavi), cast('tavi', 'magic-missile', { into: { key: 'ring-of-protection' } })))).toBe('unknown-item');
    expect(code(() => act(atRest(tavi), cast('tavi', 'magic-missile', into('korg'))))).toBe('unknown-item');
  });

  it('lets the one it works for cast what waits in it: at the level of that slot, with the numbers of the one who cast it in, and once', () => {
    const tavi = hero('tavi', 5);
    const korg = holding('korg', 5, RING);
    const filled = act(act(atRest(tavi, korg), cast('tavi', 'magic-missile', { slotLevel: 2, ...into('korg') })).encounter, cast('tavi', 'burning-hands', into('korg')));
    expect(eventsOf(filled.events, 'spell')[0]!.into).toEqual({ name: 'Ring of Spell Storing', holder: 'korg' });
    const ringed = back(korg, filled.encounter);
    expect(back(tavi, filled.encounter).slotsUsed).toEqual([1, 1, 0]);
    expect(ringed.stored![RING]).toHaveLength(2);

    const enc = turnOf(arena([characterCombatant(ringed, content, 'near'), monster('ogre', 'o1', 'near')]), 'korg');
    const dc = sheetOf(tavi, content).spellcasting!.saveDc;
    expect(turnOptions(enc, 'korg').itemSpells).toMatchObject([
      { spell: 'magic-missile', level: 2, free: true, slotLevels: [], from: { key: RING, name: 'Ring of Spell Storing', level: 2, stored: true } },
      { spell: 'burning-hands', level: 1, free: true, from: { level: 1, stored: true }, rolls: { 0: { save: { ability: 'dex', dc } } } },
    ]);
    // Four darts for the level 2 slot that put it there; a Barbarian has no slot of his own to pay with, and needs none.
    const darts = act(enc, cast('korg', 'magic-missile', { from: RING, slotLevel: 2, targets: ['o1', 'o1', 'o1', 'o1'] }), d20s([], 4));
    expect(eventsOf(darts.events, 'spell')[0]).toMatchObject({ slotLevel: 0, item: { name: 'Ring of Spell Storing', level: 2, charges: 0 } });
    expect(eventsOf(darts.events, 'damage')).toHaveLength(4);
    expect(turnOptions(turnOf(act(darts.encounter, { type: 'end_turn', actorId: 'korg' }, d20s([1], 4)).encounter, 'korg'), 'korg').itemSpells).toMatchObject([{ spell: 'burning-hands' }]);
    const spent = back(ringed, darts.encounter);
    expect(spent.stored![RING]!.map((spell) => spell.spell)).toEqual(['burning-hands']);
    expect(code(() => act(turnOf(arena([characterCombatant(spent, content, 'near'), monster('ogre', 'o1', 'near')]), 'korg'), cast('korg', 'magic-missile', { from: RING, targets: ['o1'] })))).toBe('unknown-spell');

    // The save is against the Wizard's DC, not anything of the Barbarian's.
    const flames = act(turnOf(arena([characterCombatant(spent, content, 'near'), monster('ogre', 'o1', 'near')]), 'korg'), cast('korg', 'burning-hands', { from: RING, targets: ['o1'] }), d20s([1], 4));
    expect(saveOf(flames)).toMatchObject({ dc, success: false });
    expect(back(spent, flames.encounter).stored).toBeUndefined();
  });

  it('holds two castings of one spell as one thing to choose, and gives up one at a time', () => {
    const tavi = holding('tavi', 5, RING);
    const twice = back(tavi, act(act(atRest(tavi), cast('tavi', 'magic-missile', into())).encounter, cast('tavi', 'magic-missile', into())).encounter);
    expect(twice.stored![RING]).toHaveLength(2);
    const enc = turnOf(arena([characterCombatant(twice, content, 'near'), monster('ogre', 'o1', 'near')]), 'tavi');
    expect(turnOptions(enc, 'tavi').itemSpells).toHaveLength(1);
    const one = act(enc, cast('tavi', 'magic-missile', { from: RING, targets: ['o1', 'o1', 'o1'] }), d20s([], 4));
    expect(one.encounter.combatants.tavi!.stored![RING]).toHaveLength(1);
    expect(one.encounter.combatants.tavi!.slots).toEqual(enc.combatants.tavi!.slots);
    expect(one.encounter.combatants.tavi!.sheet!.gearSpells).toHaveLength(1);
  });

  it('takes a spell in a fight from a friend who stands next to its wearer, and the wearer has it at once', () => {
    const tavi = hero('tavi', 5);
    const korg = holding('korg', 5, RING);
    const far = turnOf(field([on(characterCombatant(tavi, content, 'near'), 2, 6), on(characterCombatant(korg, content, 'near'), 8, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]), 'tavi');
    expect(turnOptions(far, 'tavi').storing).toBeUndefined();
    expect(code(() => act(far, cast('tavi', 'magic-missile', into('korg'))))).toBe('unknown-item');
    const near = turnOf(field([on(characterCombatant(tavi, content, 'near'), 7, 6), on(characterCombatant(korg, content, 'near'), 8, 6), on(monster('ogre', 'o1', 'near'), 12, 6)]), 'tavi');
    expect(turnOptions(near, 'tavi').storing).toEqual([{ holder: 'korg', key: RING, name: 'Ring of Spell Storing', room: 5, levels: [1, 2, 3] }]);
    const given = act(near, cast('tavi', 'magic-missile', into('korg')));
    expect(given.encounter.combatants.tavi!.turn.actions).toBe(0);
    expect(given.encounter.combatants.tavi!.slots).toEqual([3, 3, 2]);
    expect(eventsOf(given.events, 'damage')).toEqual([]);
    // One slot a turn, as ever: nothing more to cast into it now.
    expect(turnOptions(given.encounter, 'tavi').storing).toBeUndefined();
    expect(turnOptions(turnOf(given.encounter, 'korg'), 'korg').itemSpells).toMatchObject([{ spell: 'magic-missile', from: { key: RING, stored: true } }]);
  });

  it('takes a spell that is already running as a new casting: the one that runs goes on', () => {
    const melis = holding('melis', 5, RING);
    const hot = act(turnOf(arena([characterCombatant(melis, content, 'near'), monster('ogre', 'o1', 'near')]), 'melis'), cast('melis', 'heat-metal', { targets: ['o1'] }), d20s([1], 4));
    const slots = hot.encounter.combatants.melis!.slots!;
    const again = turnOf(act(hot.encounter, { type: 'end_turn', actorId: 'melis' }, d20s([1], 4)).encounter, 'melis');
    const kept = act(again, cast('melis', 'heat-metal', into()));
    expect(eventsOf(kept.events, 'spell')[0]).toMatchObject({ slotLevel: 2, into: { name: 'Ring of Spell Storing', holder: 'melis' } });
    expect(eventsOf(kept.events, 'damage')).toEqual([]);
    expect(kept.encounter.combatants.melis!.slots).toEqual([slots[0], slots[1]! - 1, slots[2]]);
    expect(kept.encounter.combatants.melis!.stored![RING]!.map((spell) => spell.spell)).toEqual(['heat-metal']);
    expect(kept.encounter.combatants.melis!.effects.some((effect) => effect.id === 'heat-metal')).toBe(true);
  });

  it('holds spells for one who is not attuned to it too, and gives them only to one who is; they go with it to a new owner', () => {
    const tavi = carrying('tavi', 5, one(RING));
    const kept = back(tavi, act(atRest(tavi), cast('tavi', 'magic-missile', into())).encounter);
    expect(kept.stored![RING]).toHaveLength(1);
    expect(sheetOf(kept, content).gearSpells).toBeUndefined();
    expect(sheetOf(kept, content).gearStores).toEqual({ [RING]: { item: 'Ring of Spell Storing', max: 5 } });
    // It changes hands with what is in it.
    const korg = hero('korg', 5);
    kept.inventory = kept.inventory.filter((item) => item.index !== RING);
    passUses(kept, korg, RING);
    settleGear(kept, content);
    addItems(korg.inventory, [one(RING)]);
    expect(kept.stored).toBeUndefined();
    expect(korg.stored![RING]).toHaveLength(1);
    wear(korg, RING, true, content);
    attune(korg, RING, true, content);
    expect(sheetOf(korg, content).gearSpells).toMatchObject([{ index: 'magic-missile', castLevel: 1, stored: true, from: RING }]);
    // Lost for good, the spells are lost with it.
    korg.inventory = korg.inventory.filter((item) => item.index !== RING);
    settleGear(korg, content);
    expect(korg.stored).toBeUndefined();
  });

  it('is an Ioun Stone too: the Reserve stone holds four levels', () => {
    const tavi = holding('tavi', 5, 'ioun-stone-reserve');
    expect(characterView(tavi, content).stored).toEqual({ 'ioun-stone-reserve': { name: 'Ioun Stone of Reserve', max: 4, room: 4, spells: [] } });
  });
});

describe('what the rules leave to the story', () => {
  const facing = (character: Character) => turnOf(arena([characterCombatant(character, content, 'near'), monster('ogre', 'o1', 'near')]), character.id);

  it('marks an item whose magic the GM tells, and still lets it be the shield or the sword it is', () => {
    const korg = holding('korg', 5, 'immovable-rod', 'arrow-catching-shield');
    addItems(korg.inventory, [{ index: 'dancing-sword', base: 'longsword', count: 1 }]);
    attune(korg, 'dancing-sword:longsword', true, content);
    expect(bagged(korg, 'immovable-rod').magic).toMatchObject({ narrative: true, summary: [] });
    expect(bagged(korg, 'ring-of-protection')).toBeUndefined();
    expect(bagged(holding('korg', 5, 'ring-of-protection'), 'ring-of-protection').magic).not.toHaveProperty('narrative');
    // The shield is a Shield: 2 to Armor Class, whatever else it would do.
    const bare = characterView(hero('korg', 5), content).armorClass;
    expect(characterView(korg, content).armorClass).toBe(bare + 2);
    // The sword swings like the Longsword it is made from.
    expect(bagged(korg, 'dancing-sword:longsword').magic).toMatchObject({ narrative: true, attunement: 'attuned' });
    expect(turnOptions(facing(korg), 'korg').attacks.map((attack) => attack.weapon)).toContain('dancing-sword:longsword');
  });

  it('uses up a potion the rules do not play, for the Bonus Action a potion takes, and says the GM tells the rest', () => {
    const korg = carrying('korg', 5, { index: 'potion-of-climbing', count: 2 }, one('dust-of-dryness'));
    expect(bagged(korg, 'potion-of-climbing')).toMatchObject({ use: 'drink', magic: { narrative: true } });
    const enc = facing(korg);
    expect(turnOptions(enc, 'korg').items).toMatchObject([{ item: 'potion-of-climbing', name: 'Potion of Climbing', count: 2, cost: 'bonus' }, { item: 'dust-of-dryness', cost: 'action' }]);
    const drunk = act(enc, { type: 'item', actorId: 'korg', item: 'potion-of-climbing' });
    expect(drunk.events).toEqual([{ type: 'item', combatantId: 'korg', item: 'potion-of-climbing', name: 'Potion of Climbing', targets: [], narrative: true }]);
    expect(drunk.encounter.combatants.korg!.turn).toMatchObject({ bonusUsed: true, actions: 1 });
    expect(applyCombatant(korg, drunk.encounter.combatants.korg!).inventory.find((item) => item.index === 'potion-of-climbing')!.count).toBe(1);
    // On the road too.
    const thrown = act(partyAtRest([korg], content), { type: 'item', actorId: 'korg', item: 'dust-of-dryness' });
    expect(eventsOf(thrown.events, 'item')[0]).toMatchObject({ name: 'Dust of Dryness', narrative: true });
    expect(applyCombatant(korg, thrown.encounter.combatants.korg!).inventory.some((item) => item.index === 'dust-of-dryness')).toBe(false);
  });

  it('counts the charges of a wand whose finding is the GM\'s to tell', () => {
    const tavi = holding('tavi', 5, 'wand-of-secrets');
    expect(bagged(tavi, 'wand-of-secrets').magic).toMatchObject({ summary: ['3 charges, 1d3 back at dawn', 'Action (1 charge): the GM tells what it does'] });
    expect(bagged(tavi, 'wand-of-secrets').magic).not.toHaveProperty('narrative');
    const enc = facing(tavi);
    expect(turnOptions(enc, 'tavi').powers).toEqual([{ item: 'wand-of-secrets', power: 'seek', name: 'Wand of Secrets', cost: 'action', charges: { left: 3, cost: 1 } }]);
    const used = act(enc, { type: 'item', actorId: 'tavi', item: 'wand-of-secrets' });
    expect(used.events).toEqual([{ type: 'item', combatantId: 'tavi', item: 'wand-of-secrets', name: 'Wand of Secrets', targets: [], narrative: true }]);
    expect(used.encounter.combatants.tavi!.resources).toMatchObject({ 'charges:wand-of-secrets': 2 });
    let spent = tavi;
    for (let use = 0; use < 3; use += 1) spent = applyCombatant(spent, act(partyAtRest([spent], content), { type: 'item', actorId: 'tavi', item: 'wand-of-secrets' }).encounter.combatants.tavi!);
    expect(code(() => act(partyAtRest([spent], content), { type: 'item', actorId: 'tavi', item: 'wand-of-secrets' }))).toBe('no-charges');
  });

  it('mends its wearer with a Periapt of Health once a day, and has the rules play it: Hit Points back, and Advantage against poison', () => {
    const korg = holding('korg', 5, 'periapt-of-health');
    expect(bagged(korg, 'periapt-of-health').magic!.summary).toEqual(['Action (once a day): you regain 2d4+2 Hit Points', 'Advantage on saving throws against the Poisoned condition']);
    // Whole, he has nothing to mend.
    expect(turnOptions(facing(korg), 'korg').powers).toBeUndefined();
    korg.hp -= 20;
    const mended = act(facing(korg), { type: 'item', actorId: 'korg', item: 'periapt-of-health' }, fixedRng([3, 4]));
    expect(mended.encounter.combatants.korg!.hp).toBe(korg.hp + 9);
    expect(eventsOf(mended.events, 'item')[0]).not.toHaveProperty('narrative');
    const after = applyCombatant(korg, mended.encounter.combatants.korg!);
    expect(code(() => act(facing(after), { type: 'item', actorId: 'korg', item: 'periapt-of-health' }))).toBe('no-charges');
    // On the road the Hit Points are kept, so it is nothing for the GM to tell.
    const road = act(partyAtRest([korg], content), { type: 'item', actorId: 'korg', item: 'periapt-of-health' }, fixedRng([1, 1]));
    expect(eventsOf(road.events, 'item')[0]).not.toHaveProperty('narrative');
    expect(applyCombatant(korg, road.encounter.combatants.korg!).hp).toBe(korg.hp + 4);
  });

  it('rings a Chime of Opening ten times and no more, and puts on Etherealness once a day with the plate that has it', () => {
    const tavi = holding('tavi', 5, 'chime-of-opening');
    const [view] = withUsesOutside([characterView(tavi, content)], [tavi], content);
    expect(view!.charges).toEqual({ 'chime-of-opening': { left: 10, max: 10 } });
    expect(view!.itemCasts).toMatchObject([{ spell: 'knock', narrative: true, from: { key: 'chime-of-opening', charges: { left: 10, cost: 1 } } }]);
    const rung = applyCombatant(tavi, act(partyAtRest([tavi], content), cast('tavi', 'knock', { from: 'chime-of-opening' })).encounter.combatants.tavi!);
    expect(rung.resourcesUsed['charges:chime-of-opening']).toBe(1);
    expect(longRest(rung, content, fixedRng([])).character.resourcesUsed['charges:chime-of-opening']).toBe(1);
    expect(bagged(carrying('korg', 5, { index: 'plate-armor-of-etherealness', base: 'plate-armor', count: 1 }), 'plate-armor-of-etherealness:plate-armor').magic!.summary).toEqual(['Casts Etherealness (once a day, on yourself only)']);
  });
});

const allMagicItems = (): string[] => loadSrd('magic-items').map((entry) => entry.index);

describe('magic items that call a creature', () => {
  const facing = (character: Character) => turnOf(arena([characterCombatant(character, content, 'near'), monster('ogre', 'o1', 'far')]), character.id);
  const use = (actorId: string, item: string): CombatCommand => ({ type: 'item', actorId, item, power: content.magicItem!(item)!.powers![0]!.id });
  const called = (enc: Encounter) => Object.values(enc.combatants).filter((c) => c.masterId === 'korg');

  it('a figurine wakes once a day, and what it is fights at its owner\'s side', () => {
    const korg = holding('korg', 5, 'figurine-of-wondrous-power-onyx-dog');
    expect(bagged(korg, 'figurine-of-wondrous-power-onyx-dog').magic).toMatchObject({ summary: ['Action (once a day): a creature fights for you until the fight is over (Mastiff)'] });
    expect(bagged(korg, 'figurine-of-wondrous-power-onyx-dog').magic).not.toHaveProperty('narrative');
    const enc = facing(korg);
    const woken = act(enc, use('korg', 'figurine-of-wondrous-power-onyx-dog'));
    expect(eventsOf(woken.events, 'summon')).toHaveLength(1);
    const [dog] = called(woken.encounter);
    expect(dog).toMatchObject({ ref: 'mastiff', side: 'party', masterId: 'korg', name: 'Mastiff' });
    expect(woken.encounter.order.indexOf(dog!.id)).toBe(woken.encounter.order.indexOf('korg') + 1);
    expect(woken.encounter.combatants.korg!.turn.actions).toBe(0);
    // Not twice in a day.
    const next = turnOf(act(woken.encounter, { type: 'end_turn', actorId: 'korg' }).encounter, 'korg');
    expect(code(() => act(next, use('korg', 'figurine-of-wondrous-power-onyx-dog')))).toBe('no-charges');
    expect(applyCombatant(korg, woken.encounter.combatants.korg!).resourcesUsed['daily:figurine-of-wondrous-power-onyx-dog:wake']).toBe(1);
  });

  it('the Golden Lions are two, a Bag of Tricks rolls what comes out, and an Elemental Gem works once', () => {
    const lions = act(facing(holding('korg', 5, 'figurine-of-wondrous-power-golden-lion')), use('korg', 'figurine-of-wondrous-power-golden-lion'));
    expect(called(lions.encounter).map((c) => c.name).sort()).toEqual(['Lion 1', 'Lion 2']);
    // The d8 of the gray bag: a 5 is a Panther. Three pulls a day.
    const bag = holding('korg', 5, 'bag-of-tricks-gray');
    const pulled = act(facing(bag), use('korg', 'bag-of-tricks-gray'), d20s([], 5));
    expect(called(pulled.encounter).map((c) => c.ref)).toEqual(['panther']);
    expect(applyCombatant(bag, pulled.encounter.combatants.korg!).resourcesUsed['daily:bag-of-tricks-gray:pull']).toBe(1);
    // The gem is broken: nothing of it comes back at dawn.
    const gem = holding('korg', 5, 'elemental-gem-fire');
    const broken = act(facing(gem), use('korg', 'elemental-gem-fire'));
    expect(called(broken.encounter).map((c) => c.ref)).toEqual(['fire-elemental']);
    const after = applyCombatant(gem, broken.encounter.combatants.korg!);
    expect(code(() => act(facing(after), use('korg', 'elemental-gem-fire')))).toBe('no-charges');
    expect(code(() => act(facing(longRest(after, content, fixedRng([])).character), use('korg', 'elemental-gem-fire')))).toBe('no-charges');
  });

  it('every creature such an item names has a stat block, and the table\'s limit on creatures holds', () => {
    for (const entry of allMagicItems()) {
      for (const power of content.magicItem!(entry)?.powers ?? []) for (const index of power.self?.summon?.creatures ?? []) expect(content.monster(index), `${entry}: ${index}`).toBeDefined();
    }
    const enc = facing(holding('korg', 5, 'figurine-of-wondrous-power-golden-lion'));
    enc.controlLimit = 1;
    expect(called(act(enc, use('korg', 'figurine-of-wondrous-power-golden-lion')).encounter)).toHaveLength(1);
    enc.controlLimit = 0;
    expect(code(() => act(enc, use('korg', 'figurine-of-wondrous-power-golden-lion')))).toBe('too-many');
  });
});

describe('the flying broom and carpets, the books, the bags, the rod and the rope', () => {
  const facing = (character: Character) => turnOf(arena([characterCombatant(character, content, 'near'), monster('ogre', 'o1', 'near')]), character.id);
  const use = (actorId: string, item: string, extra: Partial<Extract<CombatCommand, { type: 'item' }>> = {}): CombatCommand => ({ type: 'item', actorId, item, power: content.magicItem!(item)!.powers![0]!.id, ...extra });

  it('a Broom or a Carpet of Flying gives its rider a Fly Speed for a Magic action, as often as it likes', () => {
    const korg = holding('korg', 5, 'broom-of-flying');
    // The broom needs no Attunement: whoever merely carries it can ride it.
    expect(content.magicItem!('broom-of-flying')!.attunement).toBeUndefined();
    const carried = carrying('korg', 5, one('broom-of-flying'));
    expect(carried.attuned ?? []).toEqual([]);
    expect(act(facing(carried), use('korg', 'broom-of-flying')).encounter.combatants.korg!.effects).toContainEqual(expect.objectContaining({ id: 'fly', value: 50 }));
    expect(bagged(korg, 'broom-of-flying').magic!.summary).toEqual(['Action: a Fly Speed of 50 ft.']);
    const up = act(facing(korg), use('korg', 'broom-of-flying'));
    expect(up.encounter.combatants.korg!.effects).toContainEqual(expect.objectContaining({ id: 'fly', value: 50 }));
    expect(up.encounter.combatants.korg!.turn).toMatchObject({ bonusUsed: false, actions: 0 });
    expect(['3x5', '4x6', '5x7', '6x9'].map((size) => content.magicItem!(`carpet-of-flying-${size}`)!.powers![0]!.self!.fly)).toEqual([80, 60, 40, 30]);
  });

  it('a Manual or a Tome raises its ability score by 2, to 30 at most, for whoever carries it', () => {
    const plain = hero('korg', 5);
    const strength = characterView(plain, content).sheet.abilities.str;
    const read = carrying('korg', 5, one('manual-of-gainful-exercise'), one('manual-of-gainful-exercise'));
    // Two of the same book are one book read twice: it counts once.
    expect(characterView(read, content).sheet.abilities.str).toBe(strength + 2);
    expect(content.magicItem!('manual-of-gainful-exercise')!.mods!.scores).toEqual([{ ability: 'str', by: 2, max: 30 }]);
    expect(bagged(read, 'manual-of-gainful-exercise').magic).not.toHaveProperty('narrative');
    const books = { 'manual-of-bodily-health': 'con', 'manual-of-quickness-of-action': 'dex', 'tome-of-clear-thought': 'int', 'tome-of-leadership-and-influence': 'cha', 'tome-of-understanding': 'wis' } as const;
    for (const [book, ability] of Object.entries(books)) {
      expect(characterView(carrying('korg', 5, one(book)), content).sheet.abilities[ability], book).toBe(characterView(plain, content).sheet.abilities[ability] + 2);
    }
  });

  it('a Bag of Holding takes 500 pounds off its owner\'s back', () => {
    expect(heldApart(hero('korg', 5), content)).toBe(0);
    expect(heldApart(carrying('korg', 5, one('bag-of-holding'), one('handy-haversack')), content)).toBe(620);
    expect(heldApart(carrying('korg', 5, one('portable-hole')), content)).toBe(2000);
    expect(bagged(carrying('korg', 5, one('bag-of-holding')), 'bag-of-holding').magic!.summary).toEqual(['Holds 500 lb. that do not weigh on you']);
  });

  it('the Rod of Rulership charms whoever fails its save, once a day, and the Rope of Entanglement restrains one creature', () => {
    const ruler = holding('korg', 5, 'rod-of-rulership');
    const ruled = act(facing(ruler), use('korg', 'rod-of-rulership', { targets: ['o1'] }), d20s([2], 1));
    expect(saveOf(ruled)).toMatchObject({ ability: 'wis', dc: 15, success: false });
    expect(ruled.encounter.combatants.o1!.conditions.map((state) => state.id)).toContain('charmed');
    expect(applyCombatant(ruler, ruled.encounter.combatants.korg!).resourcesUsed['daily:rod-of-rulership:rule']).toBe(1);
    const roper = holding('korg', 5, 'rope-of-entanglement');
    const bound = act(facing(roper), use('korg', 'rope-of-entanglement', { targets: ['o1'] }), d20s([2], 1));
    expect(saveOf(bound)).toMatchObject({ ability: 'dex', dc: 15, success: false });
    expect(bound.encounter.combatants.o1!.conditions.map((state) => state.id)).toContain('restrained');
    const held = act(facing(roper), use('korg', 'rope-of-entanglement', { targets: ['o1'] }), d20s([19], 1));
    expect(held.encounter.combatants.o1!.conditions.map((state) => state.id)).not.toContain('restrained');
  });
});

describe('magic ammunition', () => {
  const ARROWS = 'ammunition-1:arrows';
  const SHOT = `shortbow|${ARROWS}`;
  const archer = (magic = 2, plain = 20): Character => {
    const lira = hero('lira', 5);
    // Lira carries a Shortbow; the arrows in her quiver are set to `plain`.
    lira.inventory = lira.inventory.filter((item) => item.index !== 'arrows');
    addItems(lira.inventory, [...(plain > 0 ? [{ index: 'arrows', count: plain }] : []), { index: 'ammunition-1', base: 'arrows', count: magic }]);
    return lira;
  };
  const facing = (character: Character) => turnOf(arena([characterCombatant(character, content, 'near'), monster('ogre', 'o1', 'far')]), character.id);
  const bows = (enc: Encounter) => turnOptions(enc, 'lira').attacks.filter((attack) => attack.weapon.startsWith('shortbow'));

  it('is the plain ammunition it is made as, under its own name', () => {
    expect(content.magicItem!('ammunition-1')).toMatchObject({ ammunition: { bonus: 1 }, rarity: 'uncommon' });
    expect(content.magicItem!('ammunition-3')!.bases).toEqual(expect.arrayContaining(['arrows', 'bolts']));
    expect(itemTitle({ index: 'ammunition-2', base: 'bolts' }, content)).toBe('Bolts +2');
    expect(bagged(archer(), ARROWS)).toMatchObject({ name: 'Arrows +1', count: 2 });
    // Left to the rules, it is what a weapon the character carries shoots.
    expect(asCarried(archer(), { index: 'ammunition-2', count: 5 }, content)).toEqual({ index: 'ammunition-2', count: 5, base: 'arrows' });
    expect(() => asCarried(archer(), { index: 'ammunition-2', count: 5, base: 'longsword' }, content)).toThrow('choose one of');
  });

  it('is offered as a shot of its own, with its bonus on the attack and the damage roll', () => {
    const enc = facing(archer());
    const [plain, magic] = bows(enc);
    expect(bows(enc)).toHaveLength(2);
    expect(plain).toMatchObject({ weapon: 'shortbow', ammo: 20 });
    expect(magic).toMatchObject({ weapon: SHOT, name: 'Shortbow (Arrows +1)', made: 'shortbow', ammo: 2, attackBonus: plain!.attackBonus + 1, targets: plain!.targets });
    expect(magic!.damage).toBe(plain!.damage.replace(/\+(\d+)$/, (_all, bonus: string) => `+${Number(bonus) + 1}`));
    const shot = act(enc, hit('lira', 'o1', SHOT), d20s([15], 4));
    const ordinary = act(enc, hit('lira', 'o1', 'shortbow'), d20s([15], 4));
    expect(eventsOf(shot.events, 'damage')[0]!.amount).toBe(eventsOf(ordinary.events, 'damage')[0]!.amount + 1);
    // The magic arrow is spent, and the plain ones are not touched.
    expect(shot.encounter.combatants.lira!.magicAmmo).toEqual([expect.objectContaining({ key: ARROWS, count: 1, shot: 1 })]);
    expect(shot.encounter.combatants.lira!.ammo).toEqual({ arrows: 20 });
    expect(ordinary.encounter.combatants.lira!.magicAmmo![0]).toMatchObject({ count: 2, shot: 0 });
  });

  it('is gone for good once shot, shoots when the plain arrows are out, and runs out', () => {
    const lira = archer(1, 0);
    const enc = facing(lira);
    expect(bows(enc).map((attack) => [attack.weapon, attack.targets.length > 0])).toEqual([['shortbow', false], [SHOT, true]]);
    expect(code(() => act(enc, hit('lira', 'o1', 'shortbow'), d20s([15], 4)))).toBe('no-ammunition');
    const shot = act(enc, hit('lira', 'o1', SHOT), d20s([15], 4));
    expect(applyCombatant(lira, shot.encounter.combatants.lira!).inventory.find((item) => item.index === 'ammunition-1')).toBeUndefined();
    const after = turnOf(act(shot.encounter, { type: 'end_turn', actorId: 'lira' }).encounter, 'lira');
    expect(bows(after).map((attack) => attack.weapon)).toEqual(['shortbow']);
    expect(code(() => act(after, hit('lira', 'o1', SHOT), d20s([15], 4)))).toBe('no-ammunition');
    // Bolts are not for a bow.
    const bolts = hero('lira', 5);
    addItems(bolts.inventory, [{ index: 'ammunition-1', base: 'bolts', count: 3 }]);
    expect(bows(facing(bolts)).map((attack) => attack.weapon)).toEqual(['shortbow']);
    expect(code(() => act(facing(bolts), hit('lira', 'o1', 'shortbow|ammunition-1:bolts'), d20s([15], 4)))).toBe('no-ammunition');
  });
});
