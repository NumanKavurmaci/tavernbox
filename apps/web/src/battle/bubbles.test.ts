import { describe, expect, it } from 'vitest';
import { discOf, placeBubble, tailOf, type Box, type Disc } from './bubbles.ts';
import type { Fighter } from './contract.ts';
import type { Beat } from './replay.ts';
import { shoutsOf, stillUp } from './Speech.tsx';

const map = { width: 1100, height: 650 };
const size = { width: 130, height: 46 };
const alone = { map, others: [], bubbles: [], number: false };
const at = (x: number, y: number): Disc => discOf({ x, y }, 1);
const covers = (box: Box, { x, y, radius }: Disc) => box.x < x + radius && box.x + box.width > x - radius && box.y < y + radius && box.y + box.height > y - radius;
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('where a bubble goes', () => {
  it('stands over the head when there is room', () => {
    const [disc, box] = [at(10, 6), placeBubble(at(10, 6), size, alone)];
    expect(box.x + box.width / 2).toBe(disc.x);
    expect(box.y + box.height).toBeLessThan(disc.y - disc.radius);
  });

  it('covers no neighbour while there is a free side, and leaves the number in sight', () => {
    const speaker = at(10, 7);
    const others = [at(9, 6), at(10, 6), at(9, 7), at(11, 7), at(11, 8)];
    const box = placeBubble(speaker, size, { ...alone, others, number: true });
    expect(others.filter((one) => covers(box, one))).toEqual([]);
    expect(covers(box, speaker)).toBe(false);
  });

  it('stays on the map in every corner and never hides who speaks', () => {
    for (const speaker of [at(0, 0), at(21, 0), at(0, 12), at(21, 12), discOf({ x: 20, y: 0 }, 2)]) {
      const box = placeBubble(speaker, size, { ...alone, number: true });
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= map.width && box.y + box.height <= map.height).toBe(true);
      expect(covers(box, speaker)).toBe(false);
    }
  });

  it('points at the disc of its speaker and not at the one above', () => {
    const [speaker, above] = [at(10, 7), at(10, 6)];
    for (const number of [true, false]) {
      const { tip } = tailOf(placeBubble(speaker, size, { ...alone, others: [above], number }), speaker);
      expect(far(tip, speaker)).toBeCloseTo(speaker.radius);
      expect(far(tip, above)).toBeGreaterThan(above.radius);
    }
  });
});

describe('whose bubbles are up', () => {
  const goblin = (id: string, x: number, y: number, more: object = {}) => ({ id, name: 'Goblin Warrior', side: 'enemy', size: 'small', health: 'healthy', conditions: [], at: { x, y }, ...more }) as unknown as Fighter;
  const beat = (more: object) => ({ key: '1:0', marks: [], ...more }) as unknown as Beat;
  const [one, two] = [goblin('goblin-1', 5, 5), goblin('goblin-2', 6, 5)];
  const shout = (fighters: Fighter[], more: object = {}) => shoutsOf(beat({ cries: [{ by: 'goblin-1', text: 'GARRR!' }], ...more }), fighters, [], map);

  it('belongs to one of two with the same name, and goes where that one goes', () => {
    const said = shout([one, two]);
    expect(said.map(({ by }) => by)).toEqual(['goblin-1']);
    // Kept as seen from the speaker, so a walk or a push takes it along.
    expect(stillUp(said, beat({ walk: { id: 'goblin-1', how: 'push', path: [{ x: 3, y: 5 }] } }), [goblin('goblin-1', 3, 5), two])).toEqual(said);
  });

  it('has none for one nobody sees, and drops it when its speaker gets out of sight', () => {
    expect(shout([two])).toEqual([]);
    expect(stillUp(shout([one, two]), beat({}), [two])).toEqual([]);
  });

  it('keeps the last words of the dead only until another steps in there', () => {
    const dead = goblin('goblin-1', 5, 5, { health: 'dead' });
    const last = shout([dead, two], { fallen: ['goblin-1'] });
    const walks = (path: object[]) => beat({ walk: { id: 'goblin-2', how: 'walk', path } });
    expect(stillUp(last, walks([{ x: 7, y: 5 }]), [dead, goblin('goblin-2', 7, 5)])).toEqual(last);
    expect(stillUp(last, walks([{ x: 5, y: 5 }, { x: 4, y: 5 }]), [dead, goblin('goblin-2', 4, 5)])).toEqual([]);
    // What it said while it lived does not outlive it.
    expect(stillUp(shout([one, two]), beat({ fallen: ['goblin-1'] }), [dead, two])).toEqual([]);
  });
});
