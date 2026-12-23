import { describe, expect, it } from 'vitest';
import { seededRng } from '../rng.ts';
import {
  BOARD_THEMES, awayFrom, canStand, cellsOf, cone, coverBetween, cube, elevation, emanation, feetBetween, footprint, formation, highGround, isIn, line, makeBoard, pathTo, reachable, regionAt, slide, sphere, traitsOfName,
  type Board,
} from './grid.ts';

/** A board drawn by hand; digits in `heights` default to flat ground. */
function draw(ground: string[], heights?: string[]): Board {
  const width = ground[0]!.length;
  return { width, height: ground.length, theme: 'grass', ground, height5: heights ?? ground.map((row) => '0'.repeat(row.length)), regions: [{ id: 'a', name: 'A', x: 0, y: 0, w: width, h: ground.length }] };
}
const field = (width: number, height: number): Board => draw(Array.from({ length: height }, () => '.'.repeat(width)));
const at = (x: number, y: number) => ({ x, y });
const TERRACE = draw(['....22', '....22', '../.22'].map((row) => row.replaceAll('2', '.').replace('../.', '.../')), ['000022', '000022', '000122']);

describe('distance', () => {
  it('measures the straight line from the nearest edge, with the corners next to a creature 5 feet away', () => {
    const board = field(12, 12);
    expect(feetBetween(board, at(0, 0), 1, at(1, 1), 1)).toBe(5);
    expect(feetBetween(board, at(0, 0), 1, at(6, 3), 1)).toBe(35);
    // A range is a circle: 20 feet straight on, but not four squares off both ways.
    expect(feetBetween(board, at(0, 0), 1, at(4, 0), 1)).toBe(20);
    expect(feetBetween(board, at(0, 0), 1, at(4, 4), 1)).toBe(30);
    expect(feetBetween(board, at(0, 0), 2, at(3, 0), 1)).toBe(10);
  });
  it('puts a creature 10 feet up out of melee, but not one on the slope', () => {
    expect(feetBetween(TERRACE, at(3, 0), 1, at(4, 0), 1)).toBe(10);
    expect(feetBetween(TERRACE, at(3, 2), 1, at(4, 2), 1)).toBe(5);
    expect(feetBetween(TERRACE, at(2, 2), 1, at(3, 2), 1)).toBe(5);
  });
  it('gives high ground its due from 10 feet on', () => {
    expect(highGround(TERRACE, at(5, 0), 1, at(0, 0), 1)).toBe('advantage');
    expect(highGround(TERRACE, at(0, 0), 1, at(5, 0), 1)).toBe('disadvantage');
    expect(highGround(TERRACE, at(3, 2), 1, at(0, 0), 1)).toBeNull();
    expect(elevation(TERRACE, at(3, 1), 2)).toBe(10);
  });
});

describe('forced movement', () => {
  const push = (board: Board, pusher: ReturnType<typeof at>, target: ReturnType<typeof at>, feet: number, rules = {}) =>
    slide(board, target, 1, awayFrom(pusher, 1, target, 1), feet, rules);
  it('pushes straight away and pulls the other way', () => {
    const board = field(8, 8);
    expect(push(board, at(1, 1), at(2, 1), 10)).toEqual({ at: at(4, 1), fell: 0 });
    expect(push(board, at(1, 1), at(2, 2), 10)).toEqual({ at: at(4, 4), fell: 0 });
    expect(slide(board, at(6, 1), 1, awayFrom(at(6, 1), 1, at(1, 1), 1), 30, { taken: (x) => (x === 1 ? 'stop' : undefined) })).toEqual({ at: at(2, 1), fell: 0 });
  });
  it('stops at walls, creatures, rising ground and the end of the map', () => {
    expect(push(draw(['....#']), at(0, 0), at(1, 0), 20).at).toEqual(at(3, 0));
    expect(push(field(6, 1), at(0, 0), at(1, 0), 20, { taken: (x: number) => (x === 3 ? 'pass' : undefined) }).at).toEqual(at(2, 0));
    expect(push(TERRACE, at(1, 0), at(2, 0), 20)).toEqual({ at: at(3, 0), fell: 0 });
    expect(push(field(4, 1), at(1, 0), at(2, 0), 20).at).toEqual(at(3, 0));
  });
  it('drops a creature off a terrace, but not down its slope or while it flies', () => {
    expect(push(TERRACE, at(5, 0), at(4, 0), 15)).toEqual({ at: at(3, 0), fell: 10 });
    expect(push(TERRACE, at(5, 2), at(4, 2), 10)).toEqual({ at: at(2, 2), fell: 0 });
    expect(push(TERRACE, at(5, 0), at(4, 0), 15, { fly: true })).toEqual({ at: at(1, 0), fell: 0 });
  });
  it('drops a Large creature only once all of it is over the edge', () => {
    expect(slide(TERRACE, at(4, 0), 2, at(-1, 0), 5)).toEqual({ at: at(4, 0), fell: 0 });
    expect(slide(TERRACE, at(4, 0), 2, at(-1, 0), 10)).toEqual({ at: at(2, 0), fell: 10 });
  });
});

describe('movement', () => {
  it('slows whoever walks through the Difficult Terrain of a spell, and lets them stop in it', () => {
    const board = draw(['.....']);
    const rough = (x: number) => x === 1 || x === 2;
    const costs = (rules: object) => reachable(board, at(0, 0), 1, 30, { rough, ...rules }).map(({ x, cost }) => [x, cost]);
    expect(costs({})).toEqual([[1, 10], [2, 20], [3, 25], [4, 30]]);
    expect(costs({ fly: true })).toEqual([[1, 5], [2, 10], [3, 15], [4, 20]]);
    expect(costs({ sure: true })).toEqual([[1, 5], [2, 10], [3, 15], [4, 20]]);
    expect(canStand(board, at(1, 0), 1, { rough })).toBe(true);
  });
  it('pays double for Difficult Terrain and goes around it when that is cheaper', () => {
    const board = draw(['.~~~.', '.....']);
    expect(pathTo(reachable(board, at(0, 0), 1, 30), at(4, 0))?.at(-1)?.cost).toBe(20);
    expect(reachable(board, at(0, 0), 1, 30).find((step) => step.x === 1 && step.y === 0)?.cost).toBe(10);
  });
  it('climbs only by the slope', () => {
    const steps = reachable(TERRACE, at(2, 0), 1, 60);
    const path = pathTo(steps, at(4, 0))!;
    expect(path.some((step) => step.x === 3 && step.y === 2)).toBe(true);
  });
  it('passes an ally without stopping there, and is stopped by an enemy', () => {
    const board = field(4, 1);
    const ally = reachable(board, at(0, 0), 1, 30, { taken: (x) => (x === 1 ? 'pass' : undefined) });
    expect(pathTo(ally, at(1, 0))).toBeNull();
    expect(pathTo(ally, at(2, 0))).toHaveLength(2);
    expect(reachable(board, at(0, 0), 1, 30, { taken: (x) => (x === 1 ? 'stop' : undefined) })).toEqual([]);
  });
  it('does not cut the corner of a wall or squeeze a Large creature through a gap', () => {
    const board = draw(['.#.', '...', '.#.']);
    expect(reachable(board, at(0, 0), 1, 5).map(({ x, y }) => [x, y])).toEqual([[0, 1]]);
    expect(pathTo(reachable(board, at(0, 0), 1, 60), at(2, 0))).toHaveLength(4);
    expect(canStand(board, at(0, 1), 2)).toBe(false);
  });
});

describe('cover', () => {
  it('knows walls, low things and clear lines', () => {
    expect(coverBetween(draw(['.....']), at(0, 0), 1, at(4, 0), 1)).toBe('none');
    expect(coverBetween(draw(['...o.']), at(0, 0), 1, at(4, 0), 1)).toBe('half');
    expect(coverBetween(draw(['.o...']), at(0, 0), 1, at(4, 0), 1)).toBe('none');
    expect(coverBetween(draw(['..#..']), at(0, 0), 1, at(4, 0), 1)).toBe('total');
    // A line that slants a little must not slip between two squares of a wall.
    expect(coverBetween(draw(Array.from({ length: 12 }, () => '.....#.....')), at(2, 6), 1, at(8, 7), 1)).toBe('total');
    expect(coverBetween(draw(['.....']), at(0, 0), 1, at(4, 0), 1, [at(2, 0)])).toBe('half');
  });
});

describe('areas', () => {
  const board = field(20, 20);
  it('catches the ally next to the target in a Fireball', () => {
    const blast = sphere(board, at(10, 10), 20);
    expect(isIn(blast, at(10, 10))).toBe(true);
    expect(isIn(blast, at(9, 10))).toBe(true);
    expect(isIn(blast, at(13, 10))).toBe(true);
    expect(isIn(blast, at(14, 10))).toBe(false);
    expect(isIn(blast, at(14, 9), 2)).toBe(false);
    expect(isIn(blast, at(13, 13))).toBe(false);
  });
  it('stops at a wall', () => {
    expect(isIn(sphere(draw(['..#..', '..#..', '..#..']), at(1, 1), 20), at(4, 1))).toBe(false);
  });
  it('widens a Cone with distance and leaves out the caster', () => {
    const fan = cone(board, at(2, 10), 1, { x: 20, y: 10.5 }, 15);
    expect(isIn(fan, at(2, 10))).toBe(false);
    const column = (x: number) => fan.filter((cell) => cell.x === x).length;
    expect([column(3), column(4), column(5), column(6)]).toEqual([1, 1, 3, 0]);
  });
  it('runs a Line, a Cube and an Emanation', () => {
    expect(line(board, at(0, 5), 1, { x: 19, y: 5.5 }, 30).map(({ x }) => x)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(line(board, at(0, 0), 1, { x: 19, y: 19 }, 100).filter(({ x, y }) => x === y).length).toBeGreaterThan(10);
    expect(cube(board, at(3, 3), 15)).toHaveLength(9);
    expect(emanation(board, at(5, 5), 1, 5)).toHaveLength(8);
    expect(emanation(board, at(5, 5), 2, 5)).toHaveLength(12);
  });
});

describe('making a board', () => {
  it('reads the ground off the zone names', () => {
    expect(traitsOfName('Kaya terasları')).toEqual(['high']);
    expect(traitsOfName('Çamurlu patika')).toEqual(['slow', 'trees']);
    expect(traitsOfName('Sur')).toEqual(['high']);
    // The foot of a wall or a stair is on the ground.
    expect(traitsOfName('Sur dibi')).toEqual([]);
    expect(traitsOfName('Merdiven altı')).toEqual([]);
    expect(traitsOfName('Uçurum kenarı')).toEqual(['chasm']);
    expect(traitsOfName('Surat')).toEqual([]);
    expect(traitsOfName('Sığ su')).toEqual(['slow', 'water']);
    expect(traitsOfName('The rock terraces')).toEqual(['high']);
    expect(traitsOfName('The muddy path')).toEqual(['slow', 'trees']);
    expect(traitsOfName('The shallow water')).toEqual(['slow', 'water']);
  });
  const names = [['Patika', 'Kaya terasları', 'Yarığın ağzı'], ['Üst sıralar', 'Sular altındaki sahne'], ['Yol'], ['Çatı'], ['Çatı', 'Merdiven', 'Kıyı', 'Depo', 'Koru'], ['Çakıl kıyı', 'İskele', 'Kaçakçı teknesi']];
  it('gives the same map for the same dice', () => {
    const plan = { zones: names[0]!.map((name, i) => ({ id: `z${i}`, name })) };
    expect(makeBoard(plan, seededRng(7))).toEqual(makeBoard(plan, seededRng(7)));
    expect(makeBoard(plan, seededRng(7))).not.toEqual(makeBoard(plan, seededRng(8)));
  });
  it('lets even a Gargantuan creature walk through every zone, and places everyone', () => {
    for (const theme of BOARD_THEMES) {
      for (const [index, list] of names.entries()) {
        for (let seed = 1; seed <= 2; seed++) {
          const board = makeBoard({ zones: list.map((name, i) => ({ id: `z${i}`, name })), theme }, seededRng(seed * 31 + index));
          expect(board.ground.every((row) => row.length === board.width)).toBe(true);
          const [start] = formation(board, 'z0', [4], 1);
          const seen = new Set(reachable(board, start!, 4, 10_000).map((step) => regionAt(board, step, 4).id).concat('z0'));
          expect(seen.size).toBe(list.length);
          const last = `z${list.length - 1}`;
          const spots = formation(board, last, [2, 1, 1, 1, 3, 1, 1, 1], -1);
          const cells = spots.flatMap((spot, i) => cellsOf(spot, [2, 1, 1, 1, 3, 1, 1, 1][i]!)).map(({ x, y }) => `${x},${y}`);
          expect(new Set(cells).size).toBe(cells.length);
        }
      }
    }
  }, 20_000);
  it('builds what an encounter asks for: a walled hall, a bridge, a chasm, a floor of its own', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const board = makeBoard(
        { theme: 'stone', zones: [{ id: 'a', name: 'Oda', traits: ['hall', 'clutter'] }, { id: 'b', name: 'Köprü', traits: ['bridge', 'chasm'], floor: 'wood' }, { id: 'c', name: 'Kaya', traits: ['high'] }] },
        seededRng(seed),
      );
      const [hall, bridge] = board.regions;
      const row = (y: number, region: { x: number; w: number }) => board.ground[y]!.slice(region.x, region.x + region.w);
      expect([row(0, hall!), row(12, hall!), row(0, bridge!), row(12, bridge!)]).toEqual(['#######', '#######', 'vvvvvvv', 'vvvvvvv']);
      expect(board.regions.map((region) => region.theme)).toEqual([undefined, 'wood', undefined]);
      const walked = reachable(board, formation(board, 'a', [4], 1)[0]!, 4, 10_000);
      expect(new Set(walked.map((step) => regionAt(board, step, 4).id).concat('a'))).toEqual(new Set(['a', 'b', 'c']));
    }
  });
  it('knows how much room each size takes', () => {
    expect([footprint('small'), footprint('medium'), footprint('large'), footprint('huge'), footprint('gargantuan')]).toEqual([1, 1, 2, 3, 4]);
  });
});
