import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CLASS_IDS, SUPPORTED_SPELLS, implementedFeatures } from '@dnd/rules-engine';
import { allSpells, ruleTexts } from '@dnd/srd-data';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { highestSpell } from './guide.ts';

let undo: (() => unknown)[] = [];
afterEach(async () => {
  for (const step of undo.reverse()) await step();
  undo = [];
});

async function start(webDistPath?: string) {
  const app = await buildApp({ database: ':memory:', webOrigins: [], logger: false, ...(webDistPath ? { webDistPath } : {}) });
  undo.push(() => app.close());
  return app;
}

describe('the guide', () => {
  interface Row {
    level: number;
    features: { index: string }[];
  }
  interface Listed {
    index: string;
    supported: boolean;
  }
  interface GuideAnswer {
    spells: Listed[];
    items: Listed[];
    classes: { levels: Row[]; subclasses: { features: Row[]; spells: Record<string, string[]> }[] }[];
    species: { id: string; traits: { index: string }[]; lineages: { id: string }[] }[];
    backgrounds: { id: string; feat: string }[];
    feats: { index: string }[];
    monsters: Record<string, unknown>[];
  }
  const guide = async () => {
    const response = await (await start()).inject({ method: 'GET', url: '/api/guide' });
    expect(response.statusCode).toBe(200);
    return response.json() as GuideAnswer;
  };
  const texts = (section: Parameters<typeof ruleTexts>[0]) => Object.keys(ruleTexts(section, 'tr'));
  const without = (section: Parameters<typeof ruleTexts>[0], indexes: string[]) => indexes.filter((index) => !texts(section).includes(index));

  it('lists every spell that has a text, up to the level the table reaches, to anyone', async () => {
    const { spells } = await guide();
    // (A text may be written before the table reaches the level of its spell.)
    const highest = Math.max(...CLASS_IDS.map(highestSpell));
    const reached = new Set(allSpells().filter((spell) => spell.level <= highest).map((spell) => spell.index));
    const written = texts('spells').filter((index) => reached.has(index));
    expect(spells.map(({ index }) => index).sort()).toEqual([...written].sort());
    expect(spells.filter(({ supported }) => supported).map(({ index }) => index).sort()).toEqual([...SUPPORTED_SPELLS].filter((index) => written.includes(index)).sort());
  });

  it('tells everything the engine gives a class and its subclasses, and has a text for each', async () => {
    const { classes } = await guide();
    const rows = classes.flatMap((cls) => [...cls.levels, ...cls.subclasses.flatMap((subclass) => subclass.features)]);
    const shown = rows.flatMap(({ level, features }) => features.map(({ index }) => `${level} ${index}`));
    expect(implementedFeatures().map(({ level, srdIndex }) => `${level} ${srdIndex}`).filter((feature) => !shown.includes(feature))).toEqual([]);
    expect(without('features', rows.flatMap(({ features }) => features.map(({ index }) => index)))).toEqual([]);
    expect(without('spells', classes.flatMap((cls) => cls.subclasses.flatMap((subclass) => Object.values(subclass.spells).flat())))).toEqual([]);
  });

  it('lists every item once, each with a text or the numbers of a weapon or armor', async () => {
    const { items } = await guide();
    const indexes = items.map(({ index }) => index);
    expect(new Set(indexes).size).toBe(indexes.length);
    expect(texts('magic-items').filter((index) => !indexes.includes(index))).toEqual([]);
    const plain = (items as (Listed & { weapon?: unknown; armor?: unknown })[]).filter(({ weapon, armor }) => !weapon && !armor).map(({ index }) => index);
    expect(without('equipment', without('magic-items', plain))).toEqual([]);
  });

  it('has a text for every species, background, feat and monster, and keeps the numbers of monsters to itself', async () => {
    const { species, backgrounds, feats, monsters } = await guide();
    expect(species.map(({ id }) => id).sort()).toEqual(texts('species').sort());
    expect(without('traits', species.flatMap(({ traits }) => traits.map(({ index }) => index)))).toEqual([]);
    expect(without('lineages', species.flatMap(({ lineages }) => lineages.map(({ id }) => id)))).toEqual([]);
    expect(backgrounds.map(({ id }) => id).sort()).toEqual(texts('backgrounds').sort());
    expect(feats.map(({ index }) => index).sort()).toEqual(texts('feats').sort());
    expect(without('feats', backgrounds.map(({ feat }) => feat))).toEqual([]);
    expect(monsters.map(({ index }) => index).sort()).toEqual(texts('monsters').sort());
    expect(new Set(monsters.flatMap(Object.keys))).toEqual(new Set(['index', 'name', 'size', 'type']));
  });

  it('opens the page at every address under /guide', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'guide-'));
    undo.push(() => rmSync(folder, { recursive: true }));
    writeFileSync(path.join(folder, 'index.html'), 'the page');
    const app = await start(folder);
    for (const url of ['/guide', '/guide/spells', '/guide/spells/fireball?server=x']) {
      expect((await app.inject({ method: 'GET', url })).body).toBe('the page');
    }
  });
});
