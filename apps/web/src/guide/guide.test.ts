import { spellHas } from './spellNames.ts';
import equipment from '@dnd/srd-data/tr/equipment.json';
import magicItems from '@dnd/srd-data/tr/magic-items.json';
import monsters from '@dnd/srd-data/tr/monsters.json';
import texts from '@dnd/srd-data/tr/spells.json';
import { describe, expect, it } from 'vitest';
import type { GuideItem, GuideSpell } from './api.ts';
import battleIcons from '../battle/monsterIcons.ts?raw';
import gameIcons from '../iconPaths.ts?raw';
import { itemIcon } from '../itemIcons.ts';
import { GAME_ARTISTS, iconCredits, iconPath } from './art.ts';
import { filterItems, readItemFilter, writeItemFilter } from './items.ts';
import { featureKey } from './Features.tsx';
import { painting, PAINTED } from './paintings.ts';
import { guideParts, isGuide } from './route.ts';
import { SHOTS, shot } from './shots.ts';
import { filterSpells, powerRows, readFilter, writeFilter } from './spells.ts';
import { armorClassText, attunementText, castingTimeText, durationText, priceText, rangeText } from './words.ts';

const spell = (own: Partial<GuideSpell>): GuideSpell => ({
  index: 'x', name: 'X', level: 1, school: 'evocation', classes: [], castingTime: 'Action', range: 'Self', components: ['V'], duration: 'Instantaneous', concentration: false, ritual: false, supported: true, ...own,
});
const find = (spells: GuideSpell[], search: string) => filterSpells(spells, readFilter(new URLSearchParams(search))).map(({ name }) => name);

describe('pictures', () => {
  it('has one of its own for every spell', () => {
    const indexes = Object.keys(texts);
    expect(indexes.filter((index) => !iconPath('spells', index))).toEqual([]);
    expect(new Set(indexes.map((index) => iconPath('spells', index))).size).toBe(indexes.length);
  });

  it('finds the icon of a feature by its name', () => {
    expect(featureKey("Hunter's Prey")).toBe('hunters-prey');
    expect(featureKey('Channel Divinity')).toBe('channel-divinity');
  });

  it('has the file of every painting it credits', () => {
    expect(PAINTED.filter((id) => !painting(id))).toEqual([]);
  });

  it('shows the same pictures of the game in both languages', () => {
    const { tr = {}, en = {} } = SHOTS;
    expect(Object.keys(en)).toEqual(Object.keys(tr));
    expect(['tr', 'en'].flatMap((language) => Object.keys(tr).filter((name) => !shot(name, language)))).toEqual([]);
    // The five things the text explains have to be on the picture too.
    const marked = ['table', 'table-phone', 'battle', 'battle-phone'];
    expect([tr, en].flatMap((shots) => marked.map((name) => shots[name]?.marks?.length))).toEqual(Array(8).fill(5));
  });

  it('has a fitting one for every item and creature', () => {
    // A sack stands for whatever has no picture.
    const items = Object.keys({ ...equipment, ...magicItems });
    expect(items.filter((index) => !iconPath('items', index) && itemIcon(index) === 'swap-bag')).toEqual([]);
    expect(Object.keys(monsters).filter((index) => !iconPath('monsters', index))).toEqual([]);
  });

  it('names the artist of every icon', () => {
    const credits = iconCredits();
    expect(credits.filter(({ artist, folder }) => artist === folder)).toEqual([]);
    expect(new Set(credits.flatMap(({ icons }) => icons.map(({ section }) => section)))).toEqual(new Set(['spells', 'items', 'monsters']));
    // The guide borrows some of the game's own icons; whoever drew one of those is named as well.
    const known = new Set(GAME_ARTISTS.map((name) => name.toLowerCase()));
    const drawn = [...`${gameIcons}${battleIcons}`.matchAll(/\/\*\* [a-z0-9-]+, by ([^*]+?) \*\//g)].map((match) => match[1] ?? '');
    expect(drawn.length).toBeGreaterThan(100);
    expect([...new Set(drawn)].filter((name) => !known.has(name.toLowerCase()))).toEqual([]);
  });});

describe('addresses', () => {
  it('tells the guide from the game', () => {
    expect(['/guide', '/guide/', '/guide/spells'].every(isGuide)).toBe(true);
    expect(['/', '/games/guide', '/guidebook'].some(isGuide)).toBe(false);
    expect(guideParts('/guide/Spells/fireball/')).toEqual(['spells', 'fireball']);
  });

  it('writes a filter the way it reads it', () => {
    const search = { q: 'fire', class: 'wizard', level: '0', ritual: '1' };
    expect(writeFilter(readFilter(new URLSearchParams(search)))).toEqual(search);
  });
});

describe('spells', () => {
  const list = [spell({ name: 'Hunter’s Mark', classes: ['ranger'], concentration: true }), spell({ name: 'Fire Bolt', level: 0, classes: ['wizard'], supported: false })];

  it('finds by name, however it is typed', () => {
    expect(find(list, "q=hunter's m")).toEqual(['Hunter’s Mark']);
    expect(find(list, 'q=FİRE')).toEqual(['Fire Bolt']);
    expect(find(list, 'q=FIREBOLT')).toEqual(['Fire Bolt']);
  });

  it('filters by class, level and mark', () => {
    expect(find(list, 'level=0')).toEqual(['Fire Bolt']);
    expect(find(list, 'class=ranger&concentration=1')).toEqual(['Hunter’s Mark']);
    expect(find(list, 'engine=1')).toEqual(['Hunter’s Mark']);
  });

  it('shows the dice at every level, and nothing when they never change', () => {
    expect(powerRows(spell({ level: 5, damage: { bySlotLevel: { 5: '8d6', 8: '11d6', 9: '12d6' } } })).map(({ level }) => level)).toEqual([5, 8, 9]);
    expect(powerRows(spell({ level: 0, damage: { byCharacterLevel: { 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' } } })).map(({ level }) => level)).toEqual([1, 5, 11, 17]);
    expect(powerRows(spell({ damage: { bySlotLevel: { 1: '1d6' } } }))).toEqual([]);
  });
});

describe('items', () => {
  const item = (own: Partial<GuideItem>): GuideItem => ({ index: 'x', name: 'X', kind: 'gear', magic: false, supported: true, ...own });
  const list = [item({ name: 'Rope' }), item({ name: 'Ring of Warmth', kind: 'ring', magic: true, rarity: 'uncommon' }), item({ name: 'Wand of Wonder', kind: 'wand', magic: true, rarity: 'rare', supported: false })];
  const found = (search: string) => filterItems(list, readItemFilter(new URLSearchParams(search))).map(({ name }) => name);

  it('filters by kind, rarity and engine', () => {
    expect(found('magic=plain')).toEqual(['Rope']);
    expect(found('magic=magic')).toEqual(['Ring of Warmth', 'Wand of Wonder']);
    expect(found('magic=rare')).toEqual(['Wand of Wonder']);
    expect(found('kind=ring&q=warm')).toEqual(['Ring of Warmth']);
    expect(found('engine=1')).toEqual(['Rope', 'Ring of Warmth']);
    expect(writeItemFilter(readItemFilter(new URLSearchParams('q=a&magic=rare')))).toEqual({ q: 'a', magic: 'rare' });
  });

  it('writes prices, armor and attunement', () => {
    expect([25, 0.5, 0.05].map(priceText)).toEqual(['25 GP', '5 SP', '5 CP']);
    const armor = { category: 'medium', baseAc: 15, dexBonus: true, maxDexBonus: 2, strMinimum: 0, stealthDisadvantage: true };
    expect(armorClassText(armor)).toBe('Zırh Sınıfı 15 + Dexterity (en çok 2)');
    expect(armorClassText({ ...armor, category: 'shield', baseAc: 2 })).toBe('Zırh Sınıfı +2');
    expect(attunementText(true)).toBe('Gerekir');
    expect(attunementText({ classes: ['druid', 'wizard'] })).toBe('Gerekir, yalnız: Druid, Wizard');
  });
});

describe('words', () => {
  it('says times and distances in the page’s language', () => {
    expect(durationText({ duration: 'up to 10 minutes', concentration: true })).toBe('Konsantrasyon, en çok 10 dakika');
    expect(durationText({ duration: 'Up to 1 hour', concentration: false })).toBe('en çok 1 saat');
    expect(castingTimeText('Reaction, which you take when you fall')).toBe('Reaction');
    expect(castingTimeText('1 minute')).toBe('1 dakika');
    expect(rangeText('60 feet')).toBe('60 ft');
  });
});

describe('looking for a spell by its Turkish name', () => {
  it('finds it, with or without the Turkish letters, and goes on finding the English one', () => {
    const fireball = { index: 'fireball', name: 'Fireball' };
    for (const typed of ['Alev topu', 'ateş', 'ATES TOPU', 'fire', '']) expect(spellHas(fireball, typed)).toBe(true);
    expect(spellHas(fireball, 'görünmezlik')).toBe(false);
    expect(spellHas({ index: 'hunters-mark', name: 'Hunter’s Mark' }, "hunter's")).toBe(true);
    expect(spellHas({ index: 'invisibility', name: 'Invisibility' }, 'INVISIBILITY')).toBe(true);
  });
});
