import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { stillness } from '../../pace.ts';
import type { Square } from '../contract.ts';
import type { Beat } from '../replay.ts';
import { CELL, outline } from '../Terrain.tsx';
import { indexOf, lookOf, type FlightKind, type Look } from './looks.ts';
import { chance, MOTES, type MoteName } from './motes.ts';
import './spells.css';

/** Where a creature stands on the drawing, and how big it is. */
export interface Spot {
  x: number;
  y: number;
  radius: number;
}

type SpotOf = (id: string) => Spot | undefined;

const DEGREES = 180 / Math.PI;
/** An area is filled by at most this many pieces, so that a phone keeps up. */
const MOST_MOTES = 40;
const MOST_GROUND = 26;
/** When something that is thrown is there, in seconds; ARRIVES_MS in replay.ts. */
const ARRIVES = 0.36;
/** How long an area takes to open. */
const OPENS = 0.32;

const vars = (values: Record<string, string | number>): CSSProperties => values as CSSProperties;
const colours = ({ tone, glow }: Look): CSSProperties => vars({ '--tone': tone, '--glow': glow });
const seconds = (value: number): string => `${value.toFixed(2)}s`;

/** `count` turns around a circle, each with its own number for what is left to chance. */
const around = (count: number): { angle: number; seed: number }[] => Array.from({ length: count }, (_, seed) => ({ angle: (seed / count) * Math.PI * 2 + chance(seed) * 0.5, seed }));

/** Pieces that point the way they go. */
const POINTED: ReadonlySet<MoteName> = new Set(['crystal', 'thorn', 'blade', 'spark', 'tentacle']);

/** The piece and the colour of the one with this number; without a colour of its own it takes the spell's. */
const pieceOf = ({ mote, mix, hues }: Look, number: number): { name: MoteName; fill?: string | undefined } => ({ name: mix && number % 2 ? mix : mote, fill: hues?.[number % hues.length] });

/** One piece on its way from one place to another; it grows, turns and fades as it goes. */
function Mote({ name, from, to, delay, scale = 1, turn = 0, fill }: { name: MoteName; from: readonly [number, number]; to: readonly [number, number]; delay: number; scale?: number; turn?: number; fill?: string | undefined }) {
  const heading = POINTED.has(name) ? Math.atan2(to[1] - from[1], to[0] - from[0]) * DEGREES + 90 : 0;
  return (
    <path
      d={MOTES[name]}
      className="sp-mote"
      style={vars({ '--x0': `${from[0].toFixed(1)}px`, '--y0': `${from[1].toFixed(1)}px`, '--x1': `${to[0].toFixed(1)}px`, '--y1': `${to[1].toFixed(1)}px`, '--r0': `${heading.toFixed(0)}deg`, '--r1': `${(heading + turn).toFixed(0)}deg`, '--s': scale.toFixed(2), animationDelay: seconds(delay), ...(fill && { fill }) })}
    />
  );
}

/** The pieces around one who is struck or helped. */
function Pieces({ look, r, delay, count }: { look: Look; r: number; delay: number; count: number }) {
  const { way } = look;
  const scale = r / 21;
  if (way === 'swirl')
    return (
      <g className="sp-swirl" style={{ animationDelay: seconds(delay) }}>
        {around(Math.min(count, 6)).map(({ angle, seed }) => (
          <path key={seed} d={MOTES[pieceOf(look, seed).name]} className="sp-piece" style={{ fill: pieceOf(look, seed).fill }} transform={`rotate(${(angle * DEGREES).toFixed(0)}) translate(${(r * 1.35).toFixed(1)} 0) scale(${scale.toFixed(2)})`} />
        ))}
      </g>
    );
  // What rises or falls stands side by side, so there is room for fewer.
  const many = way === 'burst' || way === 'gather' ? count : Math.ceil(count * 0.6);
  return around(many).map(({ angle, seed }) => {
    const [cos, sin, luck] = [Math.cos(angle), Math.sin(angle), chance(seed + 40)];
    const aside = ((seed + 0.5) / many - 0.5) * 2 * r * 1.25;
    const [from, to]: [readonly [number, number], readonly [number, number]] =
      way === 'burst' ? [[cos * r * 0.3, sin * r * 0.3], [cos * r * (1.7 + luck * 0.7), sin * r * (1.7 + luck * 0.7)]]
      : way === 'gather' ? [[cos * r * 2.3, sin * r * 2.3], [cos * r * 0.3, sin * r * 0.3]]
      : way === 'fall' ? [[aside, -r * 3.4], [aside, r * (0.2 + luck * 0.7)]]
      : [[aside, r * (0.5 + luck * 0.4)], [aside, -r * (1.3 + luck * 1.2)]];
    return <Mote key={seed} {...pieceOf(look, seed)} from={from} to={to} delay={delay + (way === 'burst' ? 0 : luck * 0.35)} scale={scale * (0.8 + luck * 0.45)} turn={way === 'burst' ? (luck - 0.5) * 140 : 0} />;
  });
}

const zigzag = (far: number, wide: number, seed: number): string => {
  const steps = Math.max(4, Math.round(far / 34));
  return Array.from({ length: steps + 1 }, (_, index) => `${index ? 'L' : 'M'}${((far * index) / steps).toFixed(1)} ${index === 0 || index === steps ? 0 : ((chance(seed + index) - 0.5) * 2 * wide).toFixed(1)}`).join('');
};

/** What opens around the target, besides the pieces. */
function Land({ look, r, delay }: { look: Look; r: number; delay: number }) {
  const late = { animationDelay: seconds(delay) };
  switch (look.land) {
    case 'column':
      return <path d={`M${-r * 0.75} ${-r * 7}H${r * 0.75}L${r} ${r * 0.35}A${r} ${r * 0.45} 0 0 1 ${-r} ${r * 0.35}Z`} className="sp-column" style={late} />;
    case 'bolt':
      return (
        <g transform={`rotate(-96) translate(${r * 7.5} 0) scale(-1 1)`}>
          <path d={zigzag(r * 7.5, 15, 3)} className="sp-line sp-jag" pathLength={1} style={late} />
          <path d={zigzag(r * 7.5, 15, 3)} className="sp-line sp-jag sp-inner" pathLength={1} style={late} />
        </g>
      );
    case 'dome':
      return (
        <g className="sp-dome" style={late}>
          <circle r={r * 1.45} />
          <path d={Array.from({ length: 6 }, (_, index) => `${index ? 'L' : 'M'}${(Math.cos((index * Math.PI) / 3) * r * 1.45).toFixed(1)} ${(Math.sin((index * Math.PI) / 3) * r * 1.45).toFixed(1)}`).join('') + 'Z'} />
        </g>
      );
    case 'reticle':
      return (
        <g className="sp-reticle" style={late}>
          <circle r={r * 1.25} />
          <path d={[0, 90, 180, 270].map((turn) => `M${(Math.cos(turn / DEGREES) * r * 0.95).toFixed(1)} ${(Math.sin(turn / DEGREES) * r * 0.95).toFixed(1)}L${(Math.cos(turn / DEGREES) * r * 1.65).toFixed(1)} ${(Math.sin(turn / DEGREES) * r * 1.65).toFixed(1)}`).join('')} />
        </g>
      );
    case 'waves':
      return [0, 1, 2].map((index) => <circle key={index} r={r * 1.7} className="sp-ring" style={{ animationDelay: seconds(delay + index * 0.16) }} />);
    case 'arcs':
      return [20, 140, 260].map((turn, index) => (
        <g key={turn} transform={`rotate(${turn})`}>
          <path d={zigzag(r * 1.9, 9, index * 9)} className="sp-line sp-jag sp-thin" pathLength={1} style={{ animationDelay: seconds(delay + index * 0.08) }} />
        </g>
      ));
    case 'bars':
      return (
        <g className="sp-bars" style={late}>
          {[-0.75, 0, 0.75].map((off) => (
            <ellipse key={off} cy={off * r} rx={r * 1.25} ry={r * 0.32} />
          ))}
        </g>
      );
    case 'ghosts':
      return [-1, 1].map((side) => <circle key={side} r={r} className="sp-ghost" style={vars({ '--x1': `${side * r * 1.5}px`, animationDelay: seconds(delay) })} />);
    case 'omen':
      return (
        <>
          <circle r={r * 1.45} className="sp-ring" style={late} />
          <g className="sp-omen" style={late}>
            <path d={MOTES[look.mote]} className="sp-body" transform={`scale(${(r / 9).toFixed(2)})`} />
          </g>
        </>
      );
    default:
      return <circle r={r * 1.45} className="sp-ring" style={late} />;
  }
}

function Landing({ at, look, delay, big = false }: { at: Spot; look: Look; delay: number; big?: boolean }) {
  const r = at.radius * (big ? 1.25 : 1);
  return (
    <g transform={`translate(${at.x} ${at.y})`}>
      <Land look={look} r={r} delay={delay} />
      <Pieces look={look} r={r} delay={delay} count={big ? 11 : 8} />
    </g>
  );
}

/** How far each dart swings off the line, by how many creatures they are shared between. */
const DARTS: Readonly<Record<number, readonly number[]>> = { 1: [-46, 6, 52], 2: [-34, 34] };

/** What goes along the line from the caster, which starts at 0, to the other end of it. */
function Along({ kind, look, end, hit, darts }: { kind: FlightKind; look: Look; end: number; hit: boolean; darts: number }) {
  const flying = `sp-flight${hit ? '' : ' sp-past'}`;
  switch (kind) {
    case 'ray':
    case 'crackle':
      return (
        <>
          <path d={`M0 0H${end}`} className="sp-line sp-ray" pathLength={1} />
          <path d={`M0 0H${end}`} className="sp-line sp-ray sp-inner" pathLength={1} />
          {kind === 'crackle' && <path d={zigzag(end, 16, 5)} className="sp-line sp-jag sp-thin sp-glowing" pathLength={1} />}
        </>
      );
    case 'jag':
      return (
        <>
          <path d={zigzag(end, 14, 1)} className="sp-line sp-jag" pathLength={1} />
          <path d={zigzag(end, 14, 1)} className="sp-line sp-jag sp-inner" pathLength={1} />
          <path d={zigzag(end * 0.8, 26, 20)} className="sp-line sp-jag sp-thin" pathLength={1} style={{ animationDelay: '0.08s' }} />
        </>
      );
    case 'vine':
      return (
          <path d={`M0 0${Array.from({ length: 6 }, (_, index) => `Q${((index + 0.5) * end) / 6} ${index % 2 ? 16 : -16} ${((index + 1) * end) / 6} 0`).join('')}`} className="sp-line sp-vine" pathLength={1} />
      );
    case 'waves':
      return [0, 1, 2].map((index) => (
        <g key={index} className={flying} style={{ animationDelay: seconds(index * 0.09) }}>
          <path d="M-7 -19Q11 0 -7 19" className="sp-line sp-thin sp-steady" />
        </g>
      ));
    case 'spray':
      return Array.from({ length: 9 }, (_, index) => (
        <Mote key={index} name={look.mote} from={[0, 0]} to={[end * (0.8 + chance(index) * 0.3), (chance(index + 9) - 0.5) * end * 0.35]} delay={index * 0.04} scale={0.6 + chance(index + 5) * 0.7} turn={60} />
      ));
    case 'drain':
      return Array.from({ length: 7 }, (_, index) => <Mote key={index} name={look.mote} from={[end, (chance(index) - 0.5) * 30]} to={[0, 0]} delay={0.2 + index * 0.09} scale={0.9} />);
    case 'darts':
      return (DARTS[darts] ?? [22]).map((bow, index) => (
        <g key={bow} className={flying} style={{ animationDelay: seconds(index * 0.06) }}>
          <g className="sp-bow" style={vars({ '--bow': `${bow}px`, animationDelay: seconds(index * 0.06) })}>
            <path d="M8 0L-6 6L-34 0L-6 -6Z" className="sp-body" />
            <circle r="3.500" className="sp-core" />
          </g>
        </g>
      ));
    default:
      return (
        <g className={flying}>
          <path d="M0 -9L-52 0L0 9Z" className="sp-tail" />
          {[-20, -34, -46].map((back, index) => (
            <path key={back} d={MOTES[look.mote]} className="sp-piece" transform={`translate(${back} ${index % 2 ? 7 : -7}) scale(${0.6 - index * 0.12})`} />
          ))}
          {kind === 'spike' ? <path d="M22 0L-6 8L-14 0L-6 -8Z" className="sp-body" /> : kind === 'star' ? <path d={MOTES.star} className="sp-body sp-turning" /> : <circle r="11" className="sp-body" />}
          {kind === 'orb' && <circle r="5" className="sp-core" />}
        </g>
      );
  }
}

function Flight({ from, to, look, hit = true, darts = 0 }: { from: Spot; to: Pick<Spot, 'x' | 'y'>; look: Look; hit?: boolean; darts?: number }) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const far = Math.hypot(dx, dy);
  if (!look.flight || far < 1) return null;
  // One that misses goes past.
  const end = hit ? far : far + CELL * 1.2;
  return (
    <g transform={`translate(${from.x} ${from.y}) rotate(${Math.atan2(dy, dx) * DEGREES + (hit ? 0 : 7)})`} style={vars({ '--far': `${end}px` })}>
      <Along kind={look.flight} look={look} end={end} hit={hit} darts={darts} />
    </g>
  );
}

/** At most `most` of the squares, scattered over all of them; the same ones every time. */
const some = <T extends Square>(cells: readonly T[], most: number): readonly T[] => {
  if (cells.length <= most) return cells;
  const luck = ({ x, y }: Square) => chance(x * 131 + y * 977);
  return [...cells].sort((a, b) => luck(a) - luck(b)).slice(0, most);
};

const centreOf = (cells: readonly Square[]): Pick<Spot, 'x' | 'y'> => {
  const middle = (of: (cell: Square) => number) => (cells.reduce((sum, cell) => sum + of(cell), 0) / cells.length + 0.5) * CELL;
  return { x: middle((cell) => cell.x), y: middle((cell) => cell.y) };
};

/** The glowing bead of Delayed Blast Fireball. */
const Bead = ({ at, className }: { at: Pick<Spot, 'x' | 'y'>; className: string }) => (
  <g transform={`translate(${at.x} ${at.y})`}>
    <g className={`sp-orb ${className}`}>
      <circle r="24" />
      <circle r="11" className="sp-heart" />
    </g>
  </g>
);

/** What a mighty spell draws over its whole area; `start` is where it comes from. While it lasts it only lies there. */
function Over({ look, cells, start, reach, delay = 0, lasting = false, layers = 0 }: { look: Look; cells: readonly Square[]; start: Pick<Spot, 'x' | 'y'>; reach: number; delay?: number; lasting?: boolean; /** How many of its bands are gone. */ layers?: number }) {
  const late = { animationDelay: seconds(delay) };
  const go = (name: string) => (lasting ? '' : ` ${name}`);
  const middle = centreOf(cells);
  switch (look.over) {
    case 'fan': {
      if (lasting) return null;
      const hues = look.hues ?? [look.tone];
      const heading = Math.atan2(middle.y - start.y, middle.x - start.x) * DEGREES;
      // A Cone is as wide as it is long: 53 degrees.
      return hues.map((hue, index) => (
        <g key={hue} transform={`translate(${start.x} ${start.y}) rotate(${(heading + ((index + 0.5) / hues.length - 0.5) * 53).toFixed(1)})`}>
          <path d={`M0 0L${reach} ${-reach * 0.055}V${reach * 0.055}Z`} className="sp-hue" style={{ fill: hue, animationDelay: seconds(delay + index * 0.05) }} />
        </g>
      ));
    }
    case 'sun':
      return lasting ? null : (
        <g transform={`translate(${start.x} ${start.y})`}>
          <g className="sp-sun" style={late}>
            {Array.from({ length: 14 }, (_, index) => (
              <path key={index} d={`M${reach * 0.16} ${-reach * 0.045}L${reach * (index % 2 ? 0.72 : 1)} 0L${reach * 0.16} ${reach * 0.045}Z`} transform={`rotate(${((index * 360) / 14).toFixed(1)})`} />
            ))}
            <circle r={reach * 0.16} />
          </g>
        </g>
      );
    case 'cracks':
      return (
        <g transform={`translate(${start.x} ${start.y})`}>
          {around(7).map(({ angle, seed }) => {
            const crack = zigzag(reach * (0.7 + chance(seed + 7) * 0.3), 22, seed * 11);
            return (
              <g key={seed} transform={`rotate(${(angle * DEGREES).toFixed(0)})`}>
                <path d={crack} className={`sp-crack${go('sp-tears')}`} pathLength={1} style={late} />
                <path d={crack} className={`sp-crack sp-deep${go('sp-tears')}`} pathLength={1} style={late} />
              </g>
            );
          })}
        </g>
      );
    case 'cage': {
      const [xs, ys] = [cells.map(({ x }) => x), cells.map(({ y }) => y)];
      const [left, top, wide, high] = [Math.min(...xs) * CELL, Math.min(...ys) * CELL, (Math.max(...xs) - Math.min(...xs) + 1) * CELL, (Math.max(...ys) - Math.min(...ys) + 1) * CELL];
      const gaps = Math.max(2, Math.round((wide / CELL) * 1.5));
      const bars = Array.from({ length: gaps - 1 }, (_, index) => ((index + 1) * wide) / gaps);
      return (
        <g className={`sp-cage${go('sp-shuts')}`} style={late}>
          <path d={bars.map((x) => `M${(left + x).toFixed(1)} ${top}v${high}`).join('')} />
          <path d={`M${left} ${top}h${wide}v${high}h${-wide}ZM${left} ${top + high / 2}h${wide}`} className="sp-frame" />
        </g>
      );
    }
    case 'bands': {
      const hues = look.hues ?? [look.tone];
      const wide = CELL / hues.length;
      return hues.map((hue, index) =>
        index < layers ? null : (
          <path
            key={hue}
            d={cells.map(({ x, y }) => `M${(x * CELL + index * wide).toFixed(1)} ${y * CELL}h${wide.toFixed(1)}v${CELL}h${(-wide).toFixed(1)}Z`).join('')}
            className={`sp-band${lasting ? (stillness() ? '' : ' sp-shimmers') : ' sp-raised'}`}
            style={{ fill: hue, animationDelay: seconds(lasting ? index * -0.3 : delay + index * 0.06) }}
          />
        ),
      );
    }
    case 'bead':
      return lasting && <Bead at={middle} className={stillness() ? '' : 'sp-bead'} />;
    default:
      return null;
  }
}

/** The four meteors of Meteor Swarm, one after the other; `reach` is how far from `at` they come down. */
function Meteors({ at, reach }: { at: Pick<Spot, 'x' | 'y'>; reach: number }) {
  return [[-0.42, -0.3], [0.4, -0.38], [-0.3, 0.4], [0.42, 0.34]].map(([x = 0, y = 0], index) => (
    <g key={index} transform={`translate(${(at.x + x * reach).toFixed(1)} ${(at.y + y * reach).toFixed(1)})`}>
      <g className="sp-meteor" style={{ animationDelay: seconds(index * 0.09) }}>
        <g transform="rotate(-62)">
          <path d="M0 -24L150 -7L118 0L150 7L0 24Z" className="sp-tail" />
          <path d="M0 -15L92 0L0 15Z" className="sp-tail sp-core" />
        </g>
        <path d={MOTES.rock} className="sp-body" transform="scale(3.8)" />
      </g>
      <circle r={reach * 0.4} className="sp-ring sp-glowing" style={{ animationDelay: seconds(ARRIVES + index * 0.09) }} />
    </g>
  ));
}

/** An area that goes off: it opens from its middle, or from its caster, over the squares it fills. */
function Area({ cells, look, caster }: { cells: readonly Square[]; look: Look; caster: Spot | undefined }) {
  const clip = useId();
  if (cells.length === 0) return null;
  const middle = centreOf(cells);
  // On a square of its own the bead has only been sent there: a beam that ends in it.
  if (look.over === 'bead' && cells.length === 1)
    return (
      <>
        {caster && <Flight from={caster} to={middle} look={{ ...look, flight: 'ray' }} />}
        <Bead at={middle} className="sp-lights" />
      </>
    );
  const start = look.own && caster ? caster : middle;
  const spots = cells.map((cell) => {
    const [x, y] = [(cell.x + 0.5) * CELL, (cell.y + 0.5) * CELL];
    return { ...cell, px: x, py: y, away: Math.hypot(x - start.x, y - start.y) };
  });
  const last = spots.reduce((far, spot) => (spot.away > far.away ? spot : far));
  const reach = last.away + CELL;
  const wait = (look.lob && caster) || look.over === 'meteors' ? ARRIVES : 0;
  // A Line runs from its caster through the middle of what it fills.
  const [dx, dy] = [middle.x - start.x, middle.y - start.y];
  const beam = look.beam && start !== middle ? `translate(${start.x} ${start.y}) rotate(${Math.atan2(dy, dx) * DEGREES})` : null;
  return (
    <>
      {look.lob && caster && <Flight from={caster} to={middle} look={{ ...look, flight: 'orb' }} />}
      <g clipPath={`url(#${clip})`}>
        <clipPath id={clip}>
          <path d={outline(cells, 0.18)} />
        </clipPath>
        <g transform={`translate(${start.x} ${start.y})`}>
          <circle r={reach} className="sp-flash" style={{ animationDelay: seconds(wait) }} />
          {!beam && <circle r={reach} className="sp-front" style={{ animationDelay: seconds(wait) }} />}
        </g>
        <Over look={look} cells={cells} start={start} reach={reach} delay={wait} />
      </g>
      {look.over === 'meteors' && <Meteors at={start} reach={reach} />}
      {beam && (
        <g transform={beam}>
          <path d={look.beam === 'jag' ? zigzag(reach, 20, 2) : `M0 0H${reach}`} className={`sp-line sp-wide ${look.beam === 'jag' ? 'sp-jag' : 'sp-ray'}`} pathLength={1} />
          <path d={look.beam === 'jag' ? zigzag(reach, 20, 2) : `M0 0H${reach}`} className={`sp-line sp-wide sp-inner ${look.beam === 'jag' ? 'sp-jag' : 'sp-ray'}`} pathLength={1} />
        </g>
      )}
      {some(spots, MOST_MOTES).map(({ x, y, px, py, away }, number) => {
        const seed = x * 13 + y * 29;
        const [luck, other] = [chance(seed), chance(seed + 3)];
        const [ux, uy] = away < 1 ? [0, -1] : [(px - start.x) / away, (py - start.y) / away];
        const [jx, jy] = [(luck - 0.5) * CELL * 0.5, (other - 0.5) * CELL * 0.5];
        const [from, to]: [readonly [number, number], readonly [number, number]] =
          look.way === 'fall' ? [[jx - 25, jy - CELL * 3], [jx, jy]]
          : look.way === 'rise' ? [[jx - ux * 20, jy - uy * 20 + 8], [jx, jy - 26]]
          : look.way === 'swirl' ? [[jx - uy * 30, jy + ux * 30], [jx + uy * 30, jy - ux * 30]]
          : look.way === 'gather' ? [[jx + ux * 30, jy + uy * 30], [jx, jy]]
          : [[jx - ux * CELL * 0.9, jy - uy * CELL * 0.9], [jx + ux * 12, jy + uy * 12]];
        const delay = wait + (look.way === 'fall' ? luck * 0.6 : (away / reach) * OPENS + luck * 0.1);
        return (
          <g key={`${x},${y}`} transform={`translate(${px} ${py})`}>
            <Mote {...pieceOf(look, number)} from={from} to={to} delay={delay} scale={1.4 + other * 0.8} turn={look.way === 'burst' ? (luck - 0.5) * 80 : 0} />
          </g>
        );
      })}
    </>
  );
}

/** The guide's pictures of the spells. They are many, so they come once a fight shows its first spell. */
let art: typeof import('../../guide/art.ts') | undefined;

/** The picture of the spell in a circle over whoever casts it. */
function Sigil({ at, name }: { at: Spot; name: string }) {
  const [, loaded] = useState(art !== undefined);
  useEffect(() => {
    if (art) return;
    let gone = false;
    // Without it the spell only lacks its picture.
    import('../../guide/art.ts').then((module) => {
      art = module;
      if (!gone) loaded(true);
    }, () => undefined);
    return () => {
      gone = true;
    };
  }, []);
  const icon = art?.iconPath('spells', indexOf(name));
  const above = at.y - at.radius * 2.1;
  return (
    <>
      <g transform={`translate(${at.x} ${at.y})`}>
        <circle r={at.radius * 1.3} className="sp-circle" />
      </g>
      {icon && (
        <g transform={`translate(${at.x} ${above < 26 ? at.y + at.radius * 2.1 : above})`}>
          <g className="sp-sigil">
            <circle r="22" />
            <path d={icon} transform="translate(-15 -15) scale(0.0586)" />
          </g>
        </g>
      )}
    </>
  );
}

/** Whether this beat is a spell, or an area of any other kind; the rest is drawn by Strikes. */
export const isMagic = ({ strike, cast, burst }: Beat): boolean => Boolean(strike?.magic || cast || burst);

/** How a spell looks between and on the creatures it is about. */
export function SpellFx({ beat: { act, strike, cast, burst, marks }, spotOf }: { beat: Beat; spotOf: SpotOf }) {
  // The number over the creature and the colour of the area say it without.
  if (stillness()) return null;
  const look = lookOf(act?.what, (strike ?? cast ?? burst)?.damage);
  const by = strike?.from ?? cast?.from ?? act?.by;
  const caster = by === undefined ? undefined : spotOf(by);
  let shown: ReactNode = null;
  if (strike) {
    const to = spotOf(strike.to);
    shown = to && (
      <>
        {caster && <Flight from={caster} to={to} look={look} hit={strike.hit} darts={1} />}
        {strike.hit && <Landing at={to} look={look} delay={look.flight ? ARRIVES : 0.1} big={marks.some(({ critical }) => critical)} />}
      </>
    );
  } else if (burst) shown = <Area cells={burst.cells} look={look} caster={caster} />;
  else if (cast) {
    const ids = [...new Set([...cast.to, ...marks.filter(({ kind }) => kind !== 'miss').map(({ id }) => id)])];
    shown = ids.map((id) => {
      const to = spotOf(id);
      const flies = look.flight !== null && id !== cast.from;
      return (
        to && (
          <g key={id}>
            {caster && flies && <Flight from={caster} to={to} look={look} darts={ids.length} />}
            <Landing at={to} look={look} delay={flies && look.flight !== 'drain' ? ARRIVES : 0.1} />
          </g>
        )
      );
    });
  }
  return (
    <g style={colours(look)}>
      {caster && act && <Sigil at={caster} name={act.what} />}
      {shown}
    </g>
  );
}

/** What stays on the ground moves a little: the flames of Wall of Fire, the daggers of Cloud of Daggers. */
export function Ground({ source, cells, damage, layers }: { source: string; cells: readonly Square[]; damage?: string | undefined; layers?: number | undefined }) {
  const look = lookOf(source, damage);
  const sway = stillness() ? 'still' : look.sway;
  const middle = cells.length > 0 ? centreOf(cells) : undefined;
  return (
    <g className="sp-ground" style={colours(look)}>
      {look.over && middle && <Over look={look} cells={cells} start={middle} reach={Math.max(...cells.map(({ x, y }) => Math.hypot((x + 0.5) * CELL - middle.x, (y + 0.5) * CELL - middle.y)))} lasting layers={layers} />}
      {/* The bead has not gone off yet: nothing burns. Bands need no pieces. */}
      {(look.over === 'bead' || look.over === 'bands' ? [] : some(cells, MOST_GROUND)).map(({ x, y }, number) => {
        const [luck, other] = [chance(x * 13 + y * 29), chance(x * 7 + y * 31)];
        return (
          <g key={`${x},${y}`} transform={`translate(${((x + 0.3 + luck * 0.4) * CELL).toFixed(1)} ${((y + 0.3 + other * 0.4) * CELL).toFixed(1)}) scale(${((look.mote === 'web' ? 1.4 : 1.1) + other * 0.6).toFixed(2)})`}>
            <path d={MOTES[pieceOf(look, number).name]} className={`sp-lying sp-${sway}`} style={{ fill: pieceOf(look, number).fill, animationDelay: `-${(luck * 3).toFixed(2)}s` }} />
          </g>
        );
      })}
    </g>
  );
}
