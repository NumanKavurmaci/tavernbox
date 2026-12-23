import { useId, type CSSProperties } from 'react';
import type { Spot } from './Strikes.tsx';

/** Where the cracks meet the rim, in degrees; uneven, so that it looks broken and not sliced. */
const CRACKS = [0, 38, 95, 131, 178, 224, 262, 315];
/** Where they meet each other, in parts of the radius from the middle. */
const HEART = { x: 0.12, y: -0.08 };

const onRim = (degrees: number, far: number) => ({ x: Math.cos((degrees * Math.PI) / 180) * far, y: Math.sin((degrees * Math.PI) / 180) * far });

/** A creature that dies: its disc breaks, the pieces drift apart, sink and fade. */
export function Shatter({ spot, icon, late }: { spot: Spot; icon: string; /** The blow is seen first. */ late: boolean }) {
  const clip = useId();
  const { radius } = spot;
  const glyph = radius * 1.2;
  return (
    <g className={`map-fx${late ? ' fx-break-late' : ''}`} transform={`translate(${spot.x} ${spot.y})`}>
      {CRACKS.map((from, index) => {
        const to = CRACKS[index + 1] ?? 360;
        const [a, b, corner, way] = [onRim(from, radius * 1.1), onRim(to, radius * 1.1), onRim((from + to) / 2, radius * 1.5), onRim((from + to) / 2, radius * (0.75 + (index % 3) * 0.2))];
        const flies = { '--dx': `${way.x}px`, '--dy': `${way.y + radius * 0.45}px`, '--turn': `${(index % 2 ? 1 : -1) * (25 + index * 7)}deg` } as CSSProperties;
        return (
          <g key={from} className="fx-shard" style={flies}>
            <clipPath id={`${clip}${index}`}>
              <path d={`M${HEART.x * radius} ${HEART.y * radius}L${a.x} ${a.y}L${corner.x} ${corner.y}L${b.x} ${b.y}Z`} />
            </clipPath>
            <g clipPath={`url(#${clip}${index})`}>
              <circle r={radius - 2} className="fx-body" />
              <path d={icon} className="fx-glyph" transform={`translate(${-glyph / 2} ${-glyph / 2}) scale(${glyph / 512})`} />
            </g>
          </g>
        );
      })}
    </g>
  );
}
