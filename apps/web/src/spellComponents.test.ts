import english from '../../../packages/srd-data/data/5e-SRD-Spells.json';
import more from '../../../packages/srd-data/data-extra/spells.json';
import { BACKGROUNDS } from '../../../packages/rules-engine/src/origins.ts';
import { CLASSES } from '../../../packages/rules-engine/src/classes.ts';
import { COMPONENT_ITEMS, SPELL_MATERIALS, missingMaterial } from '../../../packages/rules-engine/src/spell-components.ts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ItemBook } from './components/ItemInfo.tsx';
import type { CreationData, Draft } from './creation/api.ts';
import { startsWithoutFocus } from './creation/focus.ts';
import turkish from './tr/materials.json';

/** What the screens say about spell components; what only a browser shows is in `apps/web/qa/spell-components.browser.ts`. */

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });
vi.stubGlobal('document', { documentElement: { lang: '', dataset: {}, style: { setProperty: () => {} } }, addEventListener: () => {} });
vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener: () => {} }), addEventListener: () => {}, localStorage, location: { search: '' } });

let words: typeof import('./spellComponents.ts');
const speak = async (language: 'tr' | 'en') => {
  vi.resetModules();
  await (await import('./i18n.ts')).loadLanguage(language);
  words = await import('./spellComponents.ts');
};
beforeAll(() => speak('tr'));

const spells = [...english, ...more] as unknown as Array<{ index: string; components: string[]; material?: string }>;
const materials: Readonly<Record<string, string>> = turkish;
const book = (items: Record<string, { name: string; costGp: number }>) => new Map(Object.entries(items)) as unknown as ItemBook;

describe('the components on a spell card', () => {
  it('U4: every Material component has its Turkish name, with the same prices, and none is left over', () => {
    const named = spells.filter(({ material }) => material);
    expect(named.map(({ index }) => index).filter((index) => !materials[index])).toEqual([]);
    expect(Object.keys(materials).filter((index) => !named.some((spell) => spell.index === index))).toEqual([]);
    const prices = (text: string) => [...text.matchAll(/([\d.,]+)\+? (?:GP|SP|CP|Copper)/g)].map(([, amount]) => amount!.replace(/[.,]/g, '')).sort();
    for (const { index, material } of named) expect([index, prices(materials[index]!)]).toEqual([index, prices(material!)]);
    const used = (text: string) => /tüket/.test(text);
    for (const { index, material } of named) expect([index, used(materials[index]!)]).toEqual([index, /consumes/.test(material!)]);
  });

  it('U4, U9: names V, S, M and the material in the language of the table', async () => {
    const revivify = spells.find(({ index }) => index === 'revivify')!;
    expect(await words.componentsText(revivify)).toBe('V, S, M (en az 300 GP değerinde bir elmas; büyü bunu tüketir)');
    expect(await words.componentsText({ index: 'shield', components: ['V', 'S'] })).toBe('V, S');
    await speak('en');
    expect(await words.componentsText(revivify)).toBe(`V, S, M (${revivify.material})`);
    await speak('tr');
  });
});

describe('why a spell waits for its components', () => {
  const lacks = (spell: string) => ({ code: 'no-material' as const, needs: SPELL_MATERIALS[spell]!.map((part) => missingMaterial(part)) });

  it('U2: names what is missing, and what one of it costs', () => {
    const items = book({ 'diamond-300': { name: 'Diamond', costGp: 300 }, 'ruby-dust-500': { name: 'Ruby Dust', costGp: 500 }, 'platinum-ring': { name: 'Platinum Ring', costGp: 50 } });
    expect(words.lackingText(lacks('revivify'), items)).toBe('Eksik malzeme: Diamond (300 GP).');
    expect(words.lackingText(lacks('forcecage'), items)).toBe('Eksik malzeme: 3 × Ruby Dust (tanesi 500 GP).');
    expect(words.lackingText(lacks('warding-bond'), items)).toBe('Eksik malzeme: 2 × Platinum Ring (tanesi 50 GP).');
    expect(words.lackingText(lacks('gentle-repose'), items)).toBe('Eksik malzeme: 2 CP.');
    expect(words.lackingText(lacks('true-strike'), items)).toBe('Eksik malzeme: bir silah.');
    expect(words.lackingText({ code: 'no-focus' }, null)).toMatch(/Büyü odağı ya da Component Pouch/);
    expect(words.lackingText({ code: 'no-hand' }, null)).toMatch(/Boş bir el/);
    expect(words.lackingText({ code: 'no-hand', stowed: true }, null)).toMatch(/Odağın elinde/);
  });

  it('U2: has words for every spell before the names of the items are here, or when a name says the price itself', () => {
    for (const spell of Object.keys(SPELL_MATERIALS)) expect(words.lackingText(lacks(spell), null)).toMatch(/^Eksik malzeme: .+\.$/);
    expect(words.lackingText(lacks('revivify'), null)).toBe('Eksik malzeme: Diamond (300 GP).');
    expect(words.lackingText(lacks('revivify'), book({ 'diamond-300': { name: 'Diamond (300 GP)', costGp: COMPONENT_ITEMS['diamond-300']!.gp } }))).toBe('Eksik malzeme: Diamond (300 GP).');
  });

  it('U9: says it in English at an English table', async () => {
    await speak('en');
    const said = [...Object.keys(SPELL_MATERIALS).map((spell) => words.lackingText(lacks(spell), null)), words.lackingText({ code: 'no-focus' }, null), words.lackingText({ code: 'no-hand' }, null)].join(' ');
    expect(said).not.toMatch(/[çğıöşüÇĞİÖŞÜ]|malzeme|tanesi/);
    await speak('tr');
  });
});

describe('a new character without a focus', () => {
  const data = { classes: CLASSES, backgrounds: BACKGROUNDS } as unknown as CreationData;
  const without = (draft: Draft) => startsWithoutFocus(data, draft);
  const gold = (classId: keyof typeof CLASSES) => CLASSES[classId].kits.find(({ items }) => items.length === 0)!.id;

  it('U7: is warned about when it casts and takes only gold', () => {
    for (const classId of ['cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard', 'bard'] as const) expect([classId, without({ classId, kit: gold(classId), backgroundId: 'soldier' })]).toEqual([classId, true]);
    expect(without({ classId: 'fighter', kit: gold('fighter'), backgroundId: 'soldier' })).toBe(false);
    expect(without({ classId: 'fighter', subclassId: 'eldritch-knight', kit: gold('fighter'), backgroundId: 'soldier' })).toBe(true);
  });

  it('U7: is not warned about when its equipment has what it casts with', () => {
    for (const classId of ['cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard'] as const) expect([classId, without({ classId, kit: 'a', backgroundId: 'soldier' })]).toEqual([classId, false]);
    expect(without({ classId: 'bard', kit: 'a', classTools: ['lute'], backgroundId: 'soldier' })).toBe(false);
    // The Holy Symbol of an Acolyte serves a Cleric as well as its own would, unless that went for gold too.
    expect(without({ classId: 'cleric', kit: gold('cleric'), backgroundId: 'acolyte' })).toBe(false);
    expect(without({ classId: 'cleric', kit: gold('cleric'), backgroundId: 'acolyte', backgroundKit: 'gold' })).toBe(true);
    expect(without({ classId: 'wizard', kit: gold('wizard'), backgroundId: 'acolyte' })).toBe(true);
  });
});
