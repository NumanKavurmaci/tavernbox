import type { Board, Square, Steps } from './contract.ts';

// Straight neighbours first, so that a tie does not zigzag.
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
/** What is leapt over: a chasm, deep water or lava. */
const GAPS = 'vw';

export const farBetween = (a: Square, b: Square): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
export const neighbours = (a: Square, b: Square): boolean => farBetween(a, b) <= 1;

/**
 * How a walk to a square runs, read back from the costs: each step came from the cheapest neighbour it
 * can have come from, or in one leap from the other bank of a gap.
 */
export function wayTo(board: Board, steps: Steps, start: Square, goal: Square): Square[] {
  const costs = new Map(steps.map(([x, y, cost]) => [`${x},${y}`, cost]));
  costs.set(`${start.x},${start.y}`, 0);
  const costOf = ({ x, y }: Square) => costs.get(`${x},${y}`);
  const joined = (a: Square, b: Square): boolean =>
    board.height5[a.y]?.[a.x] === board.height5[b.y]?.[b.x] || board.ground[a.y]?.[a.x] === '/' || board.ground[b.y]?.[b.x] === '/';

  /** The cheapest neighbour that is one step of at most `dearest` feet away. */
  const stepFrom = (here: Square, cost: number, dearest: number): Square | null => {
    let best: Square | null = null;
    let bestCost = Infinity;
    for (const [dx, dy] of WAYS) {
      const next = { x: here.x + dx, y: here.y + dy };
      const nextCost = costOf(next);
      if (nextCost === undefined || nextCost >= bestCost || nextCost >= cost || cost - nextCost > dearest || !joined(here, next)) continue;
      best = next;
      bestCost = nextCost;
    }
    return best;
  };
  const leapFrom = (here: Square, cost: number): Square | null => {
    for (const [dx, dy] of WAYS) {
      let gap = false;
      for (let far = 1; far * 5 <= cost; far++) {
        const next = { x: here.x + dx * far, y: here.y + dy * far };
        const ground = board.ground[next.y]?.[next.x];
        if (ground === undefined) break;
        if (GAPS.includes(ground)) {
          gap = true;
          continue;
        }
        const spent = cost - (costOf(next) ?? Infinity);
        // No match yet: a big creature takes off with only its far side at the edge, so its own square lies further back.
        // Landing on Difficult Terrain costs 5 feet more.
        if (gap && (spent === far * 5 || spent === far * 5 + 5) && joined(here, next)) return next;
      }
    }
    return null;
  };

  const way = [goal];
  let here = goal;
  while (here.x !== start.x || here.y !== start.y) {
    const cost = costOf(here) ?? 0;
    // Crawling over Difficult Terrain takes 15 feet; nothing else does.
    const best = stepFrom(here, cost, 10) ?? leapFrom(here, cost) ?? stepFrom(here, cost, 15);
    // The way led past someone whose square is not among the steps.
    if (!best) return [start, ...way];
    way.unshift(best);
    here = best;
  }
  return way;
}
