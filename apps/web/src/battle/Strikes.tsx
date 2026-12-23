import { useId, type CSSProperties } from 'react';
import { toneOf } from './AreaShape.tsx';
import type { Square } from './contract.ts';
import type { Beat } from './replay.ts';
import './strikes.css';
import { CELL, outline } from './Terrain.tsx';

/** Where a creature stands on the drawing, and how big it is. */
export interface Spot {
  x: number;
  y: number;
  radius: number;
}

const DEGREES = 180 / Math.PI;
const STEEL = '#fff3d6';
const HEAL = '#7fdc9c';

/** Everything between two creatures is drawn along one line: it starts at 0 and the other stands at `far`. */
function between(from: Spot, to: Spot, aside = 0): { transform: string; far: number } {
  return { transform: `translate(${from.x} ${from.y}) rotate(${Math.atan2(to.y - from.y, to.x - from.x) * DEGREES + aside})`, far: Math.hypot(to.x - from.x, to.y - from.y) };
}

const paint = (tone: string, more: Record<string, string> = {}): CSSProperties => ({ '--tone': tone, ...more }) as CSSProperties;

/** A bolt from sky to ground: always the same, so that it does not jump when the map is drawn again. */
const JAGS = [0, 9, -11, 7, -8, 12, -6, 0];
const boltPath = (far: number): string => JAGS.map((off, index) => `${index ? 'L' : 'M'}${(far * index) / (JAGS.length - 1)} ${off}`).join('');

/** What flies from one to the other: an arrow, or magic in the colour of what it does. One that misses goes past. */
function Flight({ from, to, tone, hit, bolt }: { from: Spot; to: Spot; tone: string | null; hit: boolean; bolt: boolean }) {
  const { transform, far } = between(from, to, hit ? 0 : 7);
  const end = hit ? far : far + CELL * 1.2;
  return (
    <g transform={transform} style={paint(tone ?? STEEL, { '--far': `${end}px` })}>
      {bolt ? (
        <path d={boltPath(end)} className="fx-bolt" pathLength={1} />
      ) : (
        <g className={`fx-flight${hit ? '' : ' fx-past'}`}>
          {tone === null ? (
            <path d="M-26 0H4M-26 0l-7 -5M-26 0l-7 5M-20 0l-7 -5M-20 0l-7 5M14 0L2 -6V6Z" className="fx-arrow" />
          ) : (
            <>
              <path d="M0 -8L-46 0L0 8Z" className="fx-tail" />
              <circle r="9" className="fx-orb" />
              <circle r="4" className="fx-core" />
            </>
          )}
        </g>
      )}
    </g>
  );
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** Where something lands: a ring that opens and sparks around it. */
function Impact({ at, tone, late, big = false }: { at: Spot; tone: string; late: boolean; big?: boolean }) {
  const size = at.radius * (big ? 1.7 : 1.2);
  return (
    <g transform={`translate(${at.x} ${at.y})`} className={late ? 'fx-late' : undefined} style={paint(tone)}>
      <circle r={size} className="fx-ring" />
      <g className="fx-sparks">
        {RAYS.map((turn) => (
          <path key={turn} d={`M${size * 0.75} 0H${size * 1.25}`} transform={`rotate(${turn})`} />
        ))}
      </g>
    </g>
  );
}

/** Leads the eye from whoever acts to whom it is about; side by side there is nothing to lead over. */
function Thread({ from, to }: { from: Spot; to: Spot }) {
  const { transform, far } = between(from, to);
  const [start, end] = [from.radius * 1.2, far - to.radius * 1.2];
  return end - start < CELL / 2 ? null : <path d={`M${start} 0H${end}m-12 -9L${end} 0l-12 9`} transform={transform} className="fx-thread" />;
}

/** The mark a weapon leaves in close quarters: a cut, a thrust or a blow. */
function Blow({ from, to, damage, hit, critical }: { from: Spot; to: Spot; damage: string | undefined; hit: boolean; critical: boolean }) {
  const { transform, far } = between(from, to);
  const r = to.radius * (critical ? 1.45 : 1.1);
  const cut = <path d={`M${-r * 0.35} ${-r}Q${r * 1.1} 0 ${-r * 0.35} ${r}`} className="fx-cut" pathLength={1} />;
  return (
    <g transform={`${transform} translate(${far} 0)`} className={hit ? undefined : 'fx-weak'} style={paint(STEEL)}>
      {damage === 'piercing' ? (
        <path d={`M${-r * 1.3} 0H${r * 0.9}`} className="fx-cut fx-thrust" pathLength={1} />
      ) : damage === 'bludgeoning' ? (
        <g className="fx-blow">
          {RAYS.map((turn) => (
            <path key={turn} d={`M${r * 0.45} 0L${r * 1.15} 0`} transform={`rotate(${turn + 22})`} />
          ))}
        </g>
      ) : (
        cut
      )}
      {critical && damage !== 'bludgeoning' && <g transform="scale(-1 1) rotate(35)">{cut}</g>}
    </g>
  );
}

/** Good magic: a ring and small crosses that rise. */
function Blessing({ at, tone, crosses }: { at: Spot; tone: string; crosses: boolean }) {
  return (
    <g transform={`translate(${at.x} ${at.y})`} style={paint(tone)}>
      <circle r={at.radius * 1.15} className="fx-ring fx-ring-slow" />
      {crosses && [-0.7, 0, 0.7].map((aside, index) => <path key={aside} d={`M${aside * at.radius - 6} ${at.radius * 0.5}h12m-6 -6v12`} className="fx-cross" style={{ animationDelay: `${index * 0.12}s` }} />)}
    </g>
  );
}

/** An area that goes off opens from its middle, inside the squares it fills. */
function Blast({ cells, damage }: { cells: readonly Square[]; damage: string | undefined }) {
  const clip = useId();
  if (cells.length === 0) return null;
  const middle = (of: (cell: Square) => number) => (cells.reduce((sum, cell) => sum + of(cell), 0) / cells.length + 0.5) * CELL;
  const [x, y] = [middle((cell) => cell.x), middle((cell) => cell.y)];
  const far = Math.max(...cells.map((cell) => Math.hypot((cell.x + 0.5) * CELL - x, (cell.y + 0.5) * CELL - y))) + CELL;
  return (
    <g clipPath={`url(#${clip})`} style={paint(toneOf(damage))}>
      <clipPath id={clip}>
        <path d={outline(cells, 0.18)} />
      </clipPath>
      <g transform={`translate(${x} ${y})`}>
        <circle r={far} className="fx-blast" />
        <circle r={far} className="fx-blast fx-blast-second" />
      </g>
    </g>
  );
}

/** How a beat looks between and on the creatures it is about. The numbers over them are drawn apart. */
export function Strikes({ beat: { strike, cast, burst, marks }, spotOf }: { beat: Beat; spotOf: (id: string) => Spot | undefined }) {
  const harmed = marks.filter(({ kind }) => kind === 'damage');
  const helped = marks.filter(({ kind }) => kind === 'heal' || kind === 'temp');
  const [from, to] = [strike && spotOf(strike.from), strike && spotOf(strike.to)];
  const caster = cast && spotOf(cast.from);
  const quiet = cast && marks.length === 0 ? cast.to : [];
  return (
    <g className="map-fx" aria-hidden="true">
      {burst && <Blast cells={burst.cells} damage={burst.damage} />}
      {strike && from && to && (
        <>
          <Thread from={from} to={to} />
          {strike.kind === 'ranged' && <Flight from={from} to={to} tone={strike.magic ? toneOf(strike.damage) : null} hit={strike.hit} bolt={strike.magic && strike.damage === 'lightning'} />}
          {strike.kind === 'melee' && !strike.magic && <Blow from={from} to={to} damage={strike.damage} hit={strike.hit} critical={harmed.some(({ critical }) => critical)} />}
          {strike.hit && (strike.magic || strike.kind === 'ranged') && <Impact at={to} tone={strike.magic ? toneOf(strike.damage) : STEEL} late={strike.kind === 'ranged'} big={harmed.some(({ critical }) => critical)} />}
        </>
      )}
      {caster &&
        harmed.map(({ id }) => {
          const at = spotOf(id);
          return (
            at && (
              <g key={id}>
                {id !== cast.from && <Flight from={caster} to={at} tone={toneOf(cast.damage)} hit bolt={cast.damage === 'lightning'} />}
                <Impact at={at} tone={toneOf(cast.damage)} late={id !== cast.from} />
              </g>
            )
          );
        })}
      {helped.map(({ id, kind }) => {
        const at = spotOf(id);
        return at && <Blessing key={kind + id} at={at} tone={kind === 'heal' ? HEAL : '#8cc8ff'} crosses={kind === 'heal'} />;
      })}
      {quiet.map((id) => {
        const at = spotOf(id);
        return at && <Blessing key={id} at={at} tone={toneOf(cast?.damage)} crosses={false} />;
      })}
    </g>
  );
}
