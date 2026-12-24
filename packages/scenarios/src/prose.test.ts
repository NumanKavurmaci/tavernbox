import { describe, expect, it } from 'vitest';
import { listScenarios, loadScenario } from './load.ts';

/**
 * The rules of the writing guide that can be counted. Everything else in it
 * needs a reader; see "Writing rules" in docs/en/scenarios.md.
 */

const scenarios = listScenarios().map(({ id }) => loadScenario(id));
const words = (text: string): number => text.split(/\s+/).length;
const count = (text: string, pattern: RegExp): number => [...text.matchAll(pattern)].length;

/** What the players may hear more or less as written. */
const heard = scenarios.flatMap((scenario) => [
  { where: `${scenario.id} opening`, text: scenario.start.opening },
  ...scenario.locations.flatMap((location) => [
    { where: `${scenario.id}/${location.id}`, text: location.description },
    ...location.features.map((feature) => ({ where: `${scenario.id}/${location.id}/${feature.id}`, text: feature.description })),
  ]),
  ...scenario.encounters.flatMap(({ id, told }) => Object.values(told ?? {}).flat().map((text) => ({ where: `${scenario.id}/${id} told`, text }))),
]);

/** Shared by many people of the world, so they do not tell two characters apart. */
const TITLES = new Set(['Ana', 'Bey', 'Kaptan', 'Çavuş', 'Hanım', 'Kâhya', 'Kâtip', 'Kor', 'Muhtar', 'Nine', 'Reis', 'Usta', 'Yüzbaşı']);

describe('prose of the shipped scenarios', () => {
  it('stays short enough to listen to', () => {
    const tooLong = heard.filter(({ where, text }) => words(text) > (where.endsWith('opening') ? 90 : 60));
    expect(tooLong.map(({ where }) => where)).toEqual([]);
  });

  it('leaves thoughts and feelings to the players', () => {
    const inside = /(?<!\p{L})(?:hissed|kork|düşün|ürper|şaşır|merak ed)\S*(?:sunuz|sünüz|siniz|sınız)/iu;
    expect(heard.filter(({ text }) => inside.test(text)).map(({ where }) => where)).toEqual([]);
  });

  it('says what is there rather than what it seems to be, with at most one simile', () => {
    const vague = /sanki|gibi (?:görün|dur)/iu;
    const weak = heard.filter(({ text }) => vague.test(text) || count(text, /(?<!\p{L})gibi(?!\p{L})/giu) > 1);
    expect(weak.map(({ where }) => where)).toEqual([]);
  });

  it('opens every scenario in its own way', () => {
    const firstWords = scenarios.map((scenario) => scenario.start.opening.split(/\s+/).slice(0, 2).join(' '));
    expect(new Set(firstWords).size).toBe(scenarios.length);
    expect(scenarios.filter((scenario) => /varıyorsunuz|sizi görünce/iu.test(scenario.start.opening)).map(({ id }) => id)).toEqual([]);
  });

  it('gives every character a short line of their own', () => {
    const lines = scenarios.flatMap((scenario) => scenario.npcs.map((npc) => npc.line));
    expect(lines.filter((line) => words(line) > 25)).toEqual([]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('never gives two characters of the world the same name', () => {
    const names = scenarios.flatMap((scenario) => scenario.npcs.flatMap((npc) => npc.name.split(/[\s:,]+/).filter((part) => !TITLES.has(part))));
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });
});
