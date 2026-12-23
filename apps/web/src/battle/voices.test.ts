import type { CombatLogEvent, GameEvent } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import { logLines, type Someone } from '../logLines.ts';
import { beatsOf } from './replay.ts';
import { rowsOf } from './Speech.tsx';
import { taleOf, voiceOf } from './voices.ts';
import english from './voices.en.json';
import turkish from './voices.tr.json';

const people: Record<string, Someone> = {
  lira: { name: 'Lira', side: 'party' },
  'goblin-warrior-1': { name: 'Goblin 1', side: 'enemy', ref: 'goblin-warrior' },
  'goblin-warrior-2': { name: 'Goblin 2', side: 'enemy', ref: 'goblin-warrior' },
  'wolf-1': { name: 'Wolf', side: 'enemy', ref: 'wolf' },
};
const who = (id: string) => people[id];
const log = (seq: number, ...events: object[]) => ({ type: 'combat', seq, at: '', events, lines: events.map(({ type }: any) => type) }) as unknown as CombatLogEvent;
const swing = (attackerId: string, targetId: string, more: object = {}) => ({ type: 'attack', attackerId, targetId, attack: 'Longsword', kind: 'melee', hit: true, critical: false, ...more });
const hurt = (sourceId: string | undefined, targetId: string, type = 'slashing', source = 'Longsword') => ({ type: 'damage', sourceId, targetId, source, parts: [{ type, total: 7 }], amount: 7, tempHpLost: 0 });
const death = (combatantId: string) => ({ type: 'death', combatantId });
const said = (events: GameEvent[], voices: 'speech' | 'sounds' | 'off' = 'speech') => [...taleOf(events, who, voices).values()].flatMap(({ cries }) => [...cries.values()]);
const every = (value: unknown): string[] => (typeof value === 'string' ? [value] : Object.values(value as object).flatMap(every));

describe('the voices of monsters', () => {
  it('lets only those speak whom the party would understand, as their stat blocks say', () => {
    const [monsters = []] = Object.values(import.meta.glob<Array<{ index: string; languages: string }>>('../../../../packages/srd-data/data/5e-SRD-Monsters.json', { import: 'default', eager: true }));
    expect(monsters.length).toBeGreaterThan(300);
    const wrong = monsters.filter(({ index, languages }) => {
      const own = languages.replace(/understands.*$/i, '');
      const understood = /\b(?:Common|All)\b/.test(own) || (/telepathy/.test(languages) && !/only with creatures/.test(languages));
      // A lycanthrope in the shape of its animal, and one that can only think at others.
      const animal = /^were.*-(?:bear|boar|rat|tiger|wolf)$/.test(index);
      return voiceOf(index).speaks !== (understood && !animal);
    });
    expect(wrong.map(({ index, languages }) => `${index}: ${languages}`)).toEqual([]);
  });

  it('has the same voices, deaths and slots in both languages', () => {
    const shape = (value: unknown): unknown => (typeof value === 'string' ? [...value.matchAll(/\{\w+\}/g)].map(String).sort() : Array.isArray(value) ? value.map(shape) : Object.fromEntries(Object.entries(value as object).map(([key, inner]) => [key, shape(inner)])));
    expect(shape(english)).toEqual(shape(turkish));
  });

  it('fits every shout into two short lines', () => {
    const long = [turkish, english].flatMap(({ voices }) => every(voices)).filter((text) => rowsOf(text).some((row) => row.length > 26));
    expect(long).toEqual([]);
  });
});

describe('who shouts when', () => {
  const blows = Array.from({ length: 400 }, (_, seq) => log(seq, swing('goblin-warrior-1', 'lira'), hurt('goblin-warrior-1', 'lira')));

  it('leaves some quiet after a shout and does not say the same again at once', () => {
    const tale = taleOf(blows, who, 'speech');
    const seqs = [...tale.keys()];
    expect(seqs.length).toBeGreaterThan(30);
    expect(seqs.slice(1).every((seq, index) => seq - seqs[index]! > 5)).toBe(true);
    const texts = said(blows).map(({ text }) => text);
    expect(texts.slice(1).some((text, index) => text === texts[index])).toBe(false);
  });

  it('says the same to one who came back and knows only the end of the log', () => {
    const shouted = (from: number) => [...taleOf(blows.slice(from), who, 'speech').keys()].filter((seq) => seq > 350);
    expect(shouted(200)).toEqual(shouted(0));
  });

  it('follows the table: words, sounds alone, or nothing', () => {
    const { words, ...sounds } = turkish.voices.goblin;
    expect(said(blows).some(({ text }) => words.attack.includes(text))).toBe(true);
    expect(said(blows, 'sounds').every(({ text }) => sounds.cry.includes(text))).toBe(true);
    expect(said(blows, 'off')).toEqual([]);
    expect(said(blows.map((event) => ({ ...event, events: [swing('wolf-1', 'lira')] }) as unknown as GameEvent)).every(({ text }) => turkish.voices.wolf.cry.includes(text))).toBe(true);
  });

  it('begins a fight with one shout and lets the dying scream, but no choir and nobody who is held', () => {
    const order = ['lira', 'goblin-warrior-1', 'wolf-1'].map((id) => ({ id, ...people[id] }));
    expect(said([log(1, { type: 'combat_start', order })])).toHaveLength(1);
    const falls = ['goblin-warrior-1', 'goblin-warrior-2', 'wolf-1'].flatMap((id) => [hurt('lira', id, 'fire', 'Fireball'), death(id)]);
    expect(said([log(2, ...falls)]).map(({ by }) => by)).toEqual(['goblin-warrior-1', 'goblin-warrior-2']);
    expect(said([log(3, { type: 'condition', targetId: 'wolf-1', condition: 'paralyzed', added: true }), log(4, death('wolf-1'))])).toEqual([]);
  });

  it('never has a hero shout', () => {
    expect(said(Array.from({ length: 50 }, (_, seq) => log(seq, swing('lira', 'wolf-1', { hit: false }), hurt('wolf-1', 'lira'))))).toEqual([]);
  });
});

describe('how an enemy died', () => {
  const told = (...events: object[]) => taleOf([log(5, ...events, death('goblin-warrior-1'))], who, 'off').get(5)?.deaths.get(events.length) ?? '';
  const from = (texts: readonly string[], source: string) => texts.map((text) => text.replace('{who}', 'Lira').replace('{with}', source));
  const starts = (text: string, texts: readonly string[]) => texts.some((one) => text.startsWith(one)) && text.includes('Goblin 1');

  it('names who did it and with what, by the kind of damage', () => {
    expect(starts(told(swing('lira', 'goblin-warrior-1'), hurt('lira', 'goblin-warrior-1')), from(turkish.kills.slashing, 'Longsword'))).toBe(true);
    expect(starts(told(swing('lira', 'goblin-warrior-1', { attack: 'Longbow', kind: 'ranged' }), hurt('lira', 'goblin-warrior-1', 'piercing', 'Longbow')), from(turkish.kills['piercing-far'], 'Longbow'))).toBe(true);
    expect(starts(told(hurt('lira', 'goblin-warrior-1', 'fire', 'Fireball')), from(turkish.kills.fire, 'Fireball'))).toBe(true);
    expect(starts(told(hurt('lira', 'goblin-warrior-1', 'piercing', 'Spike Growth')), from(turkish.kills.other, 'Spike Growth'))).toBe(true);
  });

  it('tells of a death nobody dealt, and leaves the heroes to the plain line', () => {
    expect(told()).toMatch(/Goblin 1/);
    expect(told({ type: 'fall', combatantId: 'goblin-warrior-1', feet: 20 }, hurt(undefined, 'goblin-warrior-1', 'bludgeoning', 'Fall'))).toMatch(new RegExp(turkish.kills.fall.join('|')));
    expect(taleOf([log(5, death('lira'))], who, 'speech').size).toBe(0);
  });
});

describe('where it is seen', () => {
  const blow = log(9, swing('lira', 'goblin-warrior-1'), hurt('lira', 'goblin-warrior-1'), death('goblin-warrior-1'));
  const tale = taleOf([blow], who, 'speech');

  it('has the scream before the death in the log', () => {
    const lines = logLines(blow, who, tale.get(9));
    expect(lines.map((line) => 'kind' in line && line.kind)).toEqual(['hit', 'damage', 'cry', 'fall']);
    expect(lines[2]).toMatchObject({ text: expect.stringMatching(/^Goblin 1: “.+”$/) });
    expect(lines[3]).toMatchObject({ text: tale.get(9)?.deaths.get(2) });
  });

  it('goes with the blow on the map, and stands alone where a fight begins', () => {
    const start = { currentId: 'lira', combatants: [] } as never;
    expect(beatsOf([blow], start, tale).map((beat) => [beat.fallen, beat.cries?.length])).toEqual([[['goblin-warrior-1'], 1]]);
    const opening = log(1, { type: 'combat_start', order: [{ id: 'wolf-1', side: 'enemy' }] }, { type: 'turn_start', round: 1, combatantId: 'lira' });
    expect(beatsOf([opening], start, taleOf([opening], who, 'speech'))).toMatchObject([{ cries: [{ by: 'wolf-1' }] }]);
    expect(beatsOf([opening], start)).toEqual([]);
  });
});
