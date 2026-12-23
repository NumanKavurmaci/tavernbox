import type { CSSProperties } from 'react';
import type { Beat } from './replay.ts';
import { isMagic, SpellFx, type Spot } from './spells/SpellFx.tsx';
import './strikes.css';
import { CELL } from './Terrain.tsx';

export type { Spot };

const DEGREES = 180 / Math.PI;
const STEEL = '#fff3d6';
const HEAL = '#7fdc9c';

/** Everything between two creatures is drawn along one line: it starts at 0 and the other stands at `far`. */
function between(from: Spot, to: Spot, aside = 0): { transform: string; far: number } {
  return { transform: `translate(${from.x} ${from.y}) rotate(${Math.atan2(to.y - from.y, to.x - from.x) * DEGREES + aside})`, far: Math.hypot(to.x - from.x, to.y - from.y) };
}

const paint = (tone: string, more: Record<string, string> = {}): CSSProperties => ({ '--tone': tone, ...more }) as CSSProperties;

/** An arrow, or whatever else is shot or thrown. One that misses goes past. */
function Arrow({ from, to, hit }: { from: Spot; to: Spot; hit: boolean }) {
  const { transform, far } = between(from, to, hit ? 0 : 7);
  return (
    <g transform={transform} style={paint(STEEL, { '--far': `${hit ? far : far + CELL * 1.2}px` })}>
      <g className={`fx-flight${hit ? '' : ' fx-past'}`}>
        <path d="M-26 0H4M-26 0l-7 -5M-26 0l-7 5M-20 0l-7 -5M-20 0l-7 5M14 0L2 -6V6Z" className="fx-arrow" />
      </g>
    </g>
  );
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** Where something lands: a ring that opens and sparks around it. */
function Impact({ at, big }: { at: Spot; big: boolean }) {
  const size = at.radius * (big ? 1.7 : 1.2);
  return (
    <g transform={`translate(${at.x} ${at.y})`} className="fx-late" style={paint(STEEL)}>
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

/** How a beat looks between and on the creatures it is about. The numbers over them are drawn apart. */
export function Strikes({ beat, spotOf }: { beat: Beat; spotOf: (id: string) => Spot | undefined }) {
  const { strike, marks } = beat;
  const magic = isMagic(beat);
  const critical = marks.some((mark) => mark.critical);
  const [from, to] = [strike && spotOf(strike.from), strike && spotOf(strike.to)];
  // What a spell heals has its own look.
  const helped = magic ? [] : marks.filter(({ kind }) => kind === 'heal' || kind === 'temp');
  return (
    <g className="map-fx" aria-hidden="true">
      {strike && from && to && <Thread from={from} to={to} />}
      {magic && <SpellFx beat={beat} spotOf={spotOf} />}
      {strike && !magic && from && to && (
        <>
          {strike.kind === 'ranged' && <Arrow from={from} to={to} hit={strike.hit} />}
          {strike.kind === 'melee' && <Blow from={from} to={to} damage={strike.damage} hit={strike.hit} critical={critical} />}
          {strike.hit && strike.kind === 'ranged' && <Impact at={to} big={critical} />}
        </>
      )}
      {helped.map(({ id, kind }) => {
        const at = spotOf(id);
        return at && <Blessing key={kind + id} at={at} tone={kind === 'heal' ? HEAL : '#8cc8ff'} crosses={kind === 'heal'} />;
      })}
    </g>
  );
}
