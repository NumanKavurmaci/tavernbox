import { aim } from '@dnd/shared';
import { useId, type CSSProperties } from 'react';
import type { Square } from './contract.ts';
import { monsterIcon } from './monsterIcons.ts';
import { lookOf } from './spells/looks.ts';
import { Ground } from './spells/SpellFx.tsx';
import { CELL, outline } from './Terrain.tsx';

/** An area on the map: its shape as the spell describes it, and the squares it really fills. */
export interface AreaDrawing {
  shape: 'sphere' | 'cube' | 'cone' | 'line' | 'emanation' | 'squares';
  feet: number;
  /** Of a Line. */
  width?: number;
  /** The corner a Sphere is centred on, or the top-left square of a Cube. */
  at?: Square;
  /** A Cube or a Line that starts at its caster. */
  own?: boolean;
  /** The point a Cone or a Line goes toward. */
  toward?: Square;
  /** Whom a Cone, a Line or an Emanation comes from. */
  from?: { at: Square; side: number };
  /** Walls and corners cut squares off the shape. */
  squares: readonly Square[];
  /** What it deals, for its colour. */
  damage?: string | undefined;
  /** It hides, or swallows sound: that is what is drawn of it. */
  veil?: 'fog' | 'darkness' | 'silence' | undefined;
  /** It harms nobody: friends are sheltered in it. */
  shelter?: true | undefined;
  /** Of a Prismatic Wall: how many of its layers are down. */
  layers?: number | undefined;
  /** Only the light around something else. */
  glow?: boolean | undefined;
  /** The spell or the breath it comes from, by its index or name. */
  source?: string | undefined;
}

/** Being aimed, chosen, lying there, going off, or out of range. */
export type AreaMood = 'aim' | 'fixed' | 'lasting' | 'burst' | 'far';

const TONES: Readonly<Record<string, string>> = {
  fire: '#ff7a3c',
  cold: '#7fd4ff',
  lightning: '#86a8ff',
  thunder: '#b9a5ff',
  acid: '#bfe04a',
  poison: '#74cc5c',
  necrotic: '#a784d6',
  radiant: '#ffe07a',
  force: '#e08cff',
  psychic: '#ff8ad0',
};

/** Of a place that shelters friends; the green of their marks. */
const SHELTER = '#7ac796';

export const toneOf = (damage: string | undefined): string => TONES[damage ?? ''] ?? '#d9cdf2';

const polygon = (points: ReadonlyArray<readonly [number, number]>): string => `M${points.map(([x, y]) => `${x * CELL} ${y * CELL}`).join('L')}Z`;

/** The clean shape: a circle, a triangle, a strip or a square. Null where only the squares are known. */
function contour({ shape, feet, width = 5, at, own, toward, from }: AreaDrawing): string | null {
  const size = feet / 5;
  if (shape === 'sphere' && at) {
    const r = size * CELL;
    return `M${at.x * CELL - r} ${at.y * CELL}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  }
  if (shape === 'cube' && at) return polygon([[at.x, at.y], [at.x + size, at.y], [at.x + size, at.y + size], [at.x, at.y + size]]);
  if (shape === 'emanation' && from) {
    const r = (size + 0.5) * CELL;
    const [left, top, flat] = [from.at.x * CELL + CELL / 2, from.at.y * CELL + CELL / 2, (from.side - 1) * CELL];
    return `M${left} ${top - r}h${flat}a${r} ${r} 0 0 1 ${r} ${r}v${flat}a${r} ${r} 0 0 1 ${-r} ${r}h${-flat}a${r} ${r} 0 0 1 ${-r} ${-r}v${-flat}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
  }
  if ((shape === 'cone' || (shape === 'line' && own)) && from && toward) {
    const { ux, uy, edge } = aim(from.at, from.side, toward);
    // A Cone is as wide as it is long at its far end.
    const [near, far] = shape === 'cone' ? [0, size / 2] : [width / 10, width / 10];
    const point = (along: number, aside: number) => [edge.x + ux * along - uy * aside, edge.y + uy * along + ux * aside] as const;
    return polygon([point(0, -near), point(size, -far), point(size, far), point(0, near)]);
  }
  return null;
}

/**
 * The area over the ground: the shape as a thin line, and the squares it
 * fills in the colour of its damage. `mood` tells a trial from what is there.
 */
export function AreaShape({ area, mood }: { area: AreaDrawing; mood: AreaMood }) {
  const hatch = useId();
  const line = contour(area);
  const filled = outline(area.squares, 0.18);
  return (
    <g className={`map-area map-area-${mood}${area.veil ? ` map-veil-${area.veil}` : ''}${area.glow ? ' map-area-glow' : ''}`} style={{ '--tone': area.shelter ? SHELTER : area.source ? lookOf(area.source, area.damage).tone : toneOf(area.damage) } as CSSProperties} aria-hidden="true">
      {mood === 'lasting' && (
        <pattern id={hatch} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 0V14" className="map-area-hatch" />
        </pattern>
      )}
      <path d={filled} className="map-area-squares" />
      {mood === 'lasting' && !area.veil && !area.shelter && !area.glow && area.layers === undefined && <path d={filled} fill={`url(#${hatch})`} />}
      {/* A sheltering grove has the leaves of the nature spells. */}
      {mood === 'lasting' && area.source && !area.glow && <Ground source={area.shelter ? 'barkskin' : area.source} cells={area.squares} damage={area.damage} layers={area.layers} />}
      {mood === 'lasting' && area.source === 'faithful-hound' && area.squares[0] && (
        <path d={monsterIcon(area.source)} className="map-area-hound" transform={`translate(${(area.squares[0].x + 0.15) * CELL} ${(area.squares[0].y + 0.15) * CELL}) scale(${(0.7 * CELL) / 512})`} />
      )}
      {line && <path d={line} className="map-area-line" />}
    </g>
  );
}
