import { LANGUAGES, DEFAULT_LANGUAGE } from '@dnd/srd-data';
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  PREGENS,
  PregenTextsSchema,
  ScenarioSchema,
  WorldSchema,
  collectTexts,
  listScenarios,
  loadScenario,
  mapTexts,
  narrationCraft,
  pregens,
  renderWorldPrimer,
  scenarioIds,
  translations,
  worldPrimer,
} from './index.ts';

/** Everything with a translation file: its name and the prose it has in Turkish. */
const sources: [string, Record<string, string>][] = [
  ['world', collectTexts(WorldSchema, worldPrimer())],
  ['pregens', collectTexts(PregenTextsSchema, PREGENS)],
  ...scenarioIds().map((id): [string, Record<string, string>] => [`scenarios/${id}`, collectTexts(ScenarioSchema, loadScenario(id))]),
];
const languages = LANGUAGES.filter((language) => language !== DEFAULT_LANGUAGE);
const words = (value: string): number => value.split(/\s+/).length;
const numbers = (value: string): string[] => [...new Set(value.match(/\d+/g) ?? [])].sort();

describe('translate', () => {
  it('finds prose by the schema and leaves everything else alone', () => {
    const scenario = loadScenario('sonen-fener');
    const shouted = mapTexts(ScenarioSchema, scenario, () => 'X');
    expect(shouted.title).toBe('X');
    expect(shouted.start).toEqual({ location: scenario.start.location, opening: 'X', hooks: scenario.start.hooks.map(() => 'X') });
    expect(shouted.locations.map(({ id, scene }) => [id, scene])).toEqual(scenario.locations.map(({ id, scene }) => [id, scene]));
    expect(shouted.encounters.map(({ creatures }) => creatures.map(({ monster, count }) => [monster, count]))).toEqual(
      scenario.encounters.map(({ creatures }) => creatures.map(({ monster, count }) => [monster, count])),
    );
    expect(mapTexts(ScenarioSchema, scenario, (_path, original) => original)).toEqual(scenario);
  });

  it('names list entries by id', () => {
    const paths = Object.keys(collectTexts(ScenarioSchema, loadScenario('sonen-fener')));
    expect(paths).toContain('start.opening');
    expect(paths.every((path) => !/^(?:locations|npcs|endings)\.\d/.test(path))).toBe(true);
  });
});

describe.each(languages)('%s', (language) => {
  it.each(sources)('translates all of %s', (name, original) => {
    const translated = translations(name, language);
    expect(Object.keys(original).filter((path) => !translated[path]?.trim())).toEqual([]);
    expect(Object.keys(translated).filter((path) => !(path in original))).toEqual([]);
  });

  it.each(sources)('keeps the numbers of %s', (name, original) => {
    const translated = translations(name, language);
    const changed = Object.keys(original).filter((path) => translated[path] && String(numbers(original[path]!)) !== String(numbers(translated[path])));
    expect(changed).toEqual([]);
  });

  it('has no translation for a scenario that does not exist', () => {
    const files = readdirSync(new URL(`../data/${language}/scenarios/`, import.meta.url)).map((file) => file.replace(/\.json$/, ''));
    expect(files.filter((id) => !scenarioIds().includes(id))).toEqual([]);
  });

  it('is what the API hands out when asked for it', () => {
    expect(loadScenario('sonen-fener', language).title).toBe(translations('scenarios/sonen-fener', language).title);
    expect(listScenarios(language).map(({ id }) => id)).toEqual(scenarioIds());
    expect(renderWorldPrimer({ language })).toContain(translations('world', language).name);
    expect(pregens(language)[0]!.build).toMatchObject({ classId: PREGENS[0]!.build.classId, name: translations('pregens', language)[`${PREGENS[0]!.id}.build.name`] });
    expect(narrationCraft(language)).not.toEqual(narrationCraft());
  });

  it('is short enough to listen to', () => {
    const long = scenarioIds().flatMap((id) => {
      const { start, locations } = loadScenario(id, language);
      return [
        ...(words(start.opening) > 125 ? [`${id} opening`] : []),
        ...locations
          .flatMap((location) => [location, ...location.features])
          .filter(({ description }) => words(description) > 85)
          .map((place) => `${id}/${place.id}`),
      ];
    });
    expect(long).toEqual([]);
  });
});

describe('English', () => {
  it('has no Turkish left in it', () => {
    const left = sources.flatMap(([name]) =>
      Object.entries(translations(name, 'en'))
        .filter(([, value]) => /[ğışçöüâîûĞİŞÇÖÜ]/.test(value))
        .map(([path]) => `${name}: ${path}`),
    );
    expect(left).toEqual([]);
  });

  it('leaves thoughts and feelings to the players', () => {
    const inside = /\byou (?:feel|felt|think|wonder|realize|remember|are afraid|sense that)\b/i;
    const heard = scenarioIds().flatMap((id) => {
      const { start, locations, encounters } = loadScenario(id, 'en');
      return [start.opening, ...encounters.flatMap(({ told }) => Object.values(told ?? {}).flat()), ...locations.flatMap((location) => [location.description, ...location.features.map((feature) => feature.description)])];
    });
    expect(heard.filter((value) => inside.test(value))).toEqual([]);
  });
});
