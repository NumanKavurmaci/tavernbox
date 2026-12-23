import { useEffect, useState, type CSSProperties } from 'react';
import { sideOf, type Fighter } from './contract.ts';
import { ARRIVES_MS, type Beat } from './replay.ts';
import { CELL } from './Terrain.tsx';
import type { Cry } from './voices.ts';

/** How long a shout stays over the map, also while the next beat goes on; as long as `map-speech` in battle.css. */
const SHOUT_MS = 3400;
/** Letters that go on one line, and the room one of them takes. */
const LINE = 20;
const LETTER = 8.6;
const ROW = 19;
const TAIL = 9;
/** The number of what was lost stands over the head: an answer to the blow goes above it. */
const NUMBER = 38;

/** The shout in one line or two of about the same length. */
export function rowsOf(text: string): string[] {
  if (text.length <= LINE) return [text];
  const middle = text.length / 2;
  const gaps = [...text.matchAll(/ /g)].map(({ index }) => index);
  if (gaps.length === 0) return [text];
  const cut = gaps.reduce((best, gap) => (Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best));
  return [text.slice(0, cut), text.slice(cut + 1)];
}

/** What the enemies shout, in a bubble over each of them. The log says the same, so a screen reader skips it. */
export function Speech({ beat, fighters, width }: { beat: Beat | undefined; fighters: readonly Fighter[]; /** Of the map. */ width: number }) {
  const [shouts, setShouts] = useState<Array<Cry & { key: string; late: boolean }>>([]);
  useEffect(() => {
    if (!beat?.cries) return;
    const fresh = beat.cries.map((cry) => ({
      ...cry,
      key: `${beat.key}:${cry.by}`,
      // One who answers a blow has to be hit first.
      late: cry.by !== beat.act?.by && beat.marks.length > 0,
    }));
    // Whoever shouts again takes back what they said before.
    setShouts((now) => [...now.filter(({ by }) => !fresh.some((one) => one.by === by)), ...fresh]);
    // Not cleared with the beat: it outlasts it.
    setTimeout(() => setShouts((now) => now.filter((one) => !fresh.includes(one))), SHOUT_MS + ARRIVES_MS);
  }, [beat]);
  return (
    <g className="map-shouts" aria-hidden="true">
      {shouts.map(({ key, by, text, late }) => {
        const fighter = fighters.find(({ id }) => id === by);
        if (!fighter) return null;
        const side = sideOf(fighter) * CELL;
        const rows = rowsOf(text);
        const [wide, high] = [Math.max(...rows.map((row) => row.length)) * LETTER + 22, rows.length * ROW + 12];
        const mouth = { x: fighter.at.x * CELL + side / 2, y: fighter.at.y * CELL + side * 0.1 - (late ? NUMBER : 0) };
        // At the upper edge of the map there is no room over the head.
        const below = mouth.y - TAIL - high < 2;
        const tip = below ? fighter.at.y * CELL + side * 0.95 : mouth.y;
        const top = below ? tip + TAIL : tip - TAIL - high;
        const left = Math.max(3, Math.min(width - wide - 3, mouth.x - wide / 2));
        const root = below ? top + 1 : top + high - 1;
        return (
          <g key={key} className="map-speech" style={{ transformOrigin: `${mouth.x}px ${tip}px`, '--late': `${late ? ARRIVES_MS : 0}ms` } as CSSProperties}>
            <rect x={left} y={top} width={wide} height={high} rx="11" />
            <path d={`M${mouth.x - 7} ${root}L${mouth.x} ${tip}L${mouth.x + 7} ${root}`} />
            {rows.map((row, index) => (
              <text key={index} x={left + wide / 2} y={top + 6 + ROW * (index + 0.75)}>
                {row}
              </text>
            ))}
          </g>
        );
      })}
    </g>
  );
}
