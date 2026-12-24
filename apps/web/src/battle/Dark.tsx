import type { CombatView } from '@dnd/shared';
import { useId, useMemo } from 'react';
import type { Square } from './contract.ts';
import { CELL, outline } from './Terrain.tsx';

export type Gloom = Pick<CombatView, 'lit' | 'lights' | 'underwater'>;

/** The squares that are at least so dark, a step further than the map so that its edge has no corners. */
function atLeast(lit: readonly string[], level: number): Square[] {
  const [width, height] = [lit[0]?.length ?? 0, lit.length];
  const inside = (value: number, size: number) => Math.min(size - 1, Math.max(0, value));
  return Array.from({ length: (width + 2) * (height + 2) }, (_, index) => ({ x: (index % (width + 2)) - 1, y: Math.floor(index / (width + 2)) - 1 })).filter(
    ({ x, y }) => Number(lit[inside(y, height)]?.[inside(x, width)] ?? 0) >= level,
  );
}

/** The water a fight is under, Dim Light and Darkness over the ground, square by square, and the glow of what burns. */
export function Dark({ lit, lights, underwater }: Gloom) {
  const id = useId();
  const [dim, dark, clear] = useMemo(() => {
    if (!lit) return ['', '', ''];
    const [shaded, black] = [atLeast(lit, 1), atLeast(lit, 2)];
    const hidden = new Set(black.map(({ x, y }) => `${x},${y}`));
    return [outline(shaded, 0.3), outline(black, 0.3), outline(atLeast(lit, 0).filter(({ x, y }) => !hidden.has(`${x},${y}`)), 0)];
  }, [lit]);
  return (
    <g className="map-dark" aria-hidden="true">
      {underwater && <rect width="100%" height="100%" className="map-water" />}
      {dim && <path d={dim} className="map-dim" />}
      {dark && <path d={dark} className="map-darkness" />}
      {lights && (
        <>
          <radialGradient id={`${id}glow`}>
            <stop offset="0" className="map-glow-heart" />
            <stop offset="1" className="map-glow-edge" />
          </radialGradient>
          {/* A wall stops the light: it does not glow where it is dark. */}
          {clear && (
            <clipPath id={`${id}clear`}>
              <path d={clear} />
            </clipPath>
          )}
          <g {...(clear ? { clipPath: `url(#${id}clear)` } : {})}>
            {lights.map(({ source, carriedBy, at, bright, dim: further }, index) => (
              <circle key={`${source}:${carriedBy ?? index}`} cx={at.x * CELL} cy={at.y * CELL} r={((bright + further) / 5) * CELL} fill={`url(#${id}glow)`} />
            ))}
          </g>
        </>
      )}
    </g>
  );
}
