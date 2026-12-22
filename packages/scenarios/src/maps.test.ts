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
});
