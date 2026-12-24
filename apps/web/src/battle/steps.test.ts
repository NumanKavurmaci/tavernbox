import type { CombatView } from '@dnd/shared';
import { describe, expect, it } from 'vitest';
import type { Beat, Walk } from './replay.ts';
import { STEP_CLIPS } from '../stepClips.ts';
import { stepSounds, surfaceAt, treads } from './steps.ts';

const board = { width: 8, height: 2, theme: 'grass', regions: [{ id: 'hut', name: 'Kulübe', x: 6, y: 0, w: 2, h: 2, theme: 'wood' }], ground: ['...~~...', '...ww...'], height5: ['00000000', '00000000'] };
const walker = { id: 'lira', name: 'Lira', side: 'party', kind: 'character', ref: 'lira', at: { x: 0, y: 0 }, size: 'medium', conditions: [], effects: [], health: 'healthy' };
const along = (...squares: number[]) => squares.map((x) => ({ x, y: 0 }));
const beat = (walk: Partial<Walk>, more: object = {}, fight: object = {}): Beat =>
  ({ key: '1', ms: 1000, told: 1, marks: [], combat: { board, combatants: [{ ...walker, ...more }], ...fight } as unknown as CombatView, walk: { id: 'lira', how: 'walk', from: { x: 0, y: 0 }, path: [], ...walk } }) as Beat;
const heard = (one: Beat) => stepSounds(one).map(({ clip }) => clip);

describe('feet on the ground', () => {
  it('sounds as every square it crosses, and plunges into mud only once', () => {
    expect(heard(beat({ path: along(1, 2, 3, 4, 5, 6) }))).toEqual(['grass', 'grass', 'into mud', 'mud', 'grass', 'wood']);
    expect(heard(beat({ from: { x: 3, y: 0 }, path: along(4) }))).toEqual(['mud']);
  });

  it('comes down in order, within the time of the walk', () => {
    const at = stepSounds(beat({ path: along(1, 2, 3, 4) })).map((sound) => sound.at);
    expect(at.every((one, index) => Math.abs(one - [125, 375, 625, 875][index]!) <= 14)).toBe(true);
  });

  it('is silent over a gap and lands behind it', () => {
    const [only, ...others] = stepSounds(beat({ from: { x: 2, y: 1 }, path: [{ x: 5, y: 1 }] }));
    expect(others).toEqual([]);
    expect(only).toMatchObject({ clip: 'grass' });
    expect(only!.at).toBeGreaterThan(900);
  });

  it('is heard of one who is shoved only where it ends up in the mud', () => {
    expect(heard(beat({ how: 'push', path: along(1, 2) }))).toEqual([]);
    expect(heard(beat({ how: 'push', path: along(1, 2, 3) }))).toEqual(['into mud']);
    expect(heard(beat({ how: 'teleport', path: along(3) }))).toEqual([]);
  });

  it('is not heard of those who fly or float', () => {
    expect(heard(beat({ path: along(1, 2) }, { effects: ['fly'] }))).toEqual([]);
    expect(heard(beat({ path: along(1, 2) }, { ref: 'ghost' }))).toEqual([]);
  });

  it('takes longer strides the larger the creature, and feels the mud under any part of it', () => {
    expect(stepSounds(beat({ path: along(1, 2, 3, 4) }, { size: 'huge' })).length).toBeLessThan(4);
    expect(surfaceAt(board as never, { x: 2, y: 0 }, 2)).toBe('mud');
  });

  it('is only a push and bubbles under water', () => {
    expect(heard(beat({ path: along(1, 3) }, {}, { underwater: true })).every((clip) => clip === 'depths')).toBe(true);
  });

  it('knows which monsters have no use for the ground, as their stat blocks say', () => {
    const [monsters = []] = Object.values(import.meta.glob<Array<{ index: string; speed: Record<string, string> }>>('../../../../packages/srd-data/data/5e-SRD-Monsters.json', { import: 'default', eager: true }));
    expect(monsters.length).toBeGreaterThan(300);
    const fliers = monsters.filter(({ speed }) => speed['fly'] && Number.parseInt(speed['walk'] ?? '0', 10) <= 10);
    expect(fliers.filter(({ index }) => treads({ ref: index, effects: [] })).map(({ index }) => index)).toEqual([]);
    // A Shadow walks, but there is nothing of it to be heard.
    const still = monsters.filter(({ index, speed }) => index !== 'shadow' && !speed['fly'] && !treads({ ref: index, effects: [] }));
    expect(still.map(({ index }) => index)).toEqual([]);
  });

  it('has several recordings of every ground, none reaching into the next', () => {
    const all = Object.values(STEP_CLIPS).flat();
    expect(Object.values(STEP_CLIPS).every((takes) => takes.length >= 3)).toBe(true);
    expect(all.filter(([from, seconds], index) => index > 0 && all[index - 1]![0]! + all[index - 1]![1]! + 0.05 > from! || !(seconds! > 0.15))).toEqual([]);
  });
});
