import texts from '@dnd/srd-data/tr/spells.json';
import { describe, expect, it } from 'vitest';
import type { GuideSpell } from './api.ts';
import { iconCredits, iconPath } from './art.ts';
import { guideParts, isGuide } from './route.ts';
import { filterSpells, powerRows, readFilter, writeFilter } from './spells.ts';
import { castingTimeText, durationText, rangeText } from './words.ts';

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

  it('names the artist of every icon', () => {
    const credits = iconCredits('spells');
    expect(credits.filter(({ artist, folder }) => artist === folder)).toEqual([]);
    expect(credits.flatMap(({ icons }) => icons.map(({ index }) => index)).sort()).toEqual(Object.keys(texts).sort());
  });
});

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

  it('shows the dice only up to what the game reaches', () => {
    expect(powerRows(spell({ level: 5, damage: { bySlotLevel: { 5: '8d6', 6: '9d6', 7: '10d6' } } })).map(({ level }) => level)).toEqual([5, 6]);
    expect(powerRows(spell({ level: 0, damage: { byCharacterLevel: { 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' } } })).map(({ level }) => level)).toEqual([1, 5, 11]);
    expect(powerRows(spell({ damage: { bySlotLevel: { 1: '1d6' } } }))).toEqual([]);
  });
});

describe('words', () => {
  it('says times and distances in the page’s language', () => {
    expect(durationText({ duration: 'up to 10 minutes', concentration: true })).toBe('Concentration, en çok 10 dakika');
    expect(durationText({ duration: 'Up to 1 hour', concentration: false })).toBe('en çok 1 saat');
    expect(castingTimeText('Reaction, which you take when you fall')).toBe('Reaction');
    expect(castingTimeText('1 minute')).toBe('1 dakika');
    expect(rangeText('60 feet')).toBe('60 ft');
  });
});
