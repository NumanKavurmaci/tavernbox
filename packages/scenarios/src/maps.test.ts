import { getMonster } from '@dnd/srd-data';
import { describe, expect, it } from 'vitest';
import { loadScenario, scenarioIds } from './load.ts';
import { encounterMap, encounterMaps } from './maps.ts';

describe('battle maps', () => {
  it('has a map for every encounter with creatures, zone by zone, and none without an encounter', () => {
    const wanted = scenarioIds().flatMap((id) =>
      loadScenario(id).encounters.filter((encounter) => encounter.creatures.length > 0).map((encounter) => `${id}/${encounter.id}: ${encounter.zones?.length ?? 2}`),
    );
    const written = Object.entries(encounterMaps()).flatMap(([id, encounters]) => Object.entries(encounters).map(([encounter, map]) => `${id}/${encounter}: ${map.zones.length}`));
    expect(written.sort()).toEqual(wanted.sort());
  });

  it('gives a zone the floor of the map unless it has its own', () => {
    const scenario = loadScenario('forty-days');
    expect(encounterMap(scenario, 'fener-baskini')).toMatchObject({
      theme: 'grass',
      zones: [{ floor: 'grass', traits: ['trees'] }, { floor: 'stone', traits: ['hall', 'high'] }, { floor: 'stone', traits: ['hall', 'clutter'] }],
    });
    expect(encounterMap(scenario, 'yok')).toBeUndefined();
  });

  it('is the same in every language, and for two fights in the same place', () => {
    const [tr, en] = [loadScenario('price-of-iron'), loadScenario('price-of-iron', 'en')];
    expect(encounterMap(en, 'kopru-pususu')).toEqual(encounterMap(tr, 'kopru-pususu'));
    expect(encounterMap(tr, 'uyanan-kalp')).toEqual(encounterMap(tr, 'kopru-pususu'));
  });

  it('says how dark a place is, and keeps the ground of a place whatever its light', () => {
    const scenario = loadScenario('ash-forge');
    const [dark, dim] = [encounterMap(scenario, 'kalip-salonu-bekcileri'), encounterMap(scenario, 'cikista-pusu')];
    expect([dark?.light, dim?.light]).toEqual(['dark', 'dim']);
    expect(dark?.seed).not.toContain('dark');
    expect(encounterMap(scenario, 'ustanin-terazisi')).not.toHaveProperty('light');
  });

  it('says which fights are under water, and only on the sea floor', () => {
    const scenario = loadScenario('forty-days');
    const fleet = encounterMap(scenario, 'filonun-nobeti');
    expect(fleet?.underwater).toBe(true);
    expect(fleet?.seed).not.toContain('underwater');
    // The cabin on the sea floor is dry.
    expect(encounterMap(scenario, 'yoklama')).not.toHaveProperty('underwater');
    const wet = Object.values(encounterMaps()).flatMap((maps) => Object.values(maps)).filter((map) => map.underwater);
    expect([...new Set(wet.map((map) => map.theme))]).toEqual(['deep']);
  });

  it('puts in a lair only fights with a monster that has one', () => {
    expect(encounterMap(loadScenario('nameless-deep'), 'derinin-teklifi')?.lair).toBe(true);
    const homeless = scenarioIds().flatMap((id) => {
      const scenario = loadScenario(id);
      return scenario.encounters
        .filter((encounter) => encounterMap(scenario, encounter.id)?.lair && !encounter.creatures.some(({ monster }) => getMonster(monster).lairXp))
        .map((encounter) => `${id}/${encounter.id}`);
    });
    expect(homeless).toEqual([]);
  });

  it('leaves in the dark only creatures that can see there', () => {
    const blind = scenarioIds().flatMap((id) => {
      const scenario = loadScenario(id);
      return scenario.encounters
        .filter((encounter) => encounterMap(scenario, encounter.id)?.light === 'dark')
        .flatMap((encounter) => encounter.creatures.map(({ monster }) => monster))
        .filter((monster) => !/darkvision|blindsight|truesight|tremorsense/.test(JSON.stringify(getMonster(monster)?.senses)));
    });
    expect(blind).toEqual([]);
  });
});
