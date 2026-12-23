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
    const scenario = loadScenario('kirk-gun');
    expect(encounterMap(scenario, 'fener-baskini')).toMatchObject({
      theme: 'grass',
      zones: [{ floor: 'grass', traits: ['trees'] }, { floor: 'stone', traits: ['hall', 'high'] }, { floor: 'stone', traits: ['hall', 'clutter'] }],
    });
    expect(encounterMap(scenario, 'yok')).toBeUndefined();
  });

  it('is the same in every language, and for two fights in the same place', () => {
    const [tr, en] = [loadScenario('demirin-bedeli'), loadScenario('demirin-bedeli', 'en')];
    expect(encounterMap(en, 'kopru-pususu')).toEqual(encounterMap(tr, 'kopru-pususu'));
    expect(encounterMap(tr, 'uyanan-kalp')).toEqual(encounterMap(tr, 'kopru-pususu'));
  });

  it('says how dark a place is, and keeps the ground of a place whatever its light', () => {
    const scenario = loadScenario('kul-ocagi');
    const [dark, dim] = [encounterMap(scenario, 'kalip-salonu-bekcileri'), encounterMap(scenario, 'cikista-pusu')];
    expect([dark?.light, dim?.light]).toEqual(['dark', 'dim']);
    expect(dark?.seed).not.toContain('dark');
    expect(encounterMap(scenario, 'ustanin-terazisi')).not.toHaveProperty('light');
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
