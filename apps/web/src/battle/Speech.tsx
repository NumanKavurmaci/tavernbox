import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { discOf, placeBubble, tailOf, type Box } from './bubbles.ts';
import { sideOf, squaresOf, type Fighter } from './contract.ts';
import { ARRIVES_MS, type Beat } from './replay.ts';
import { CELL } from './Terrain.tsx';
import type { Cry } from './voices.ts';

/** How long a shout stays over the map, also while the next beat goes on; as long as `map-speech` in battle.css. */
const SHOUT_MS = 3400;
/** Letters that go on one line, and the room one of them takes. */
const LINE = 20;
const LETTER = 8.6;
const ROW = 19;
/** The name over it: the same, smaller. */
const NAME = 6.9;
const NAME_ROW = 15;

/** A shout that is up on the map, with its bubble as seen from the place of whoever shouts. */
export interface Shout extends Cry {
  key: string;
  /** One who answers a blow has to be hit first. */
  late: boolean;
  /** It is the last one of a creature that dies. */
  dying: boolean;
  box: Box;
}

/** The shout in one line or two of about the same length. */
export function rowsOf(text: string): string[] {
  if (text.length <= LINE) return [text];
  const middle = text.length / 2;
  const gaps = [...text.matchAll(/ /g)].map(({ index }) => index);
  if (gaps.length === 0) return [text];
  const cut = gaps.reduce((best, gap) => (Math.abs(gap - middle) < Math.abs(best - middle) ? gap : best));
  return [text.slice(0, cut), text.slice(cut + 1)];
}

/** The bubble of a shout next to its speaker, away from the others and their bubbles. */
function boxOf({ text, late }: Pick<Shout, 'text' | 'late'>, speaker: Fighter, fighters: readonly Fighter[], shouts: readonly Shout[], map: { width: number; height: number }): Box {
  const rows = rowsOf(text);
  const size = { width: Math.max(speaker.name.length * NAME, ...rows.map((row) => row.length * LETTER)) + 22, height: NAME_ROW + rows.length * ROW + 12 };
  const others = fighters.filter(({ id, health }) => id !== speaker.id && health !== 'dead').map((one) => discOf(one.at, sideOf(one)));
  const bubbles = shouts.flatMap(({ by, box }) => {
    const at = fighters.find(({ id }) => id === by)?.at;
    return at && by !== speaker.id ? [{ ...box, x: box.x + at.x * CELL, y: box.y + at.y * CELL }] : [];
  });
  const box = placeBubble(discOf(speaker.at, sideOf(speaker)), size, { map, others, bubbles, number: late });
  return { ...box, x: box.x - speaker.at.x * CELL, y: box.y - speaker.at.y * CELL };
}

/** The shouts a beat begins with. */
export function shoutsOf(beat: Beat | undefined, fighters: readonly Fighter[], before: readonly Shout[], map: { width: number; height: number }): Shout[] {
  const fresh: Shout[] = [];
  for (const cry of beat?.cries ?? []) {
    const speaker = fighters.find(({ id }) => id === cry.by);
    // Nobody sees who it is: the log tells of it.
    if (!beat || !speaker) continue;
    const said = { ...cry, key: `${beat.key}:${cry.by}`, late: cry.by !== beat.act?.by && beat.marks.length > 0, dying: beat.fallen?.includes(cry.by) === true };
    fresh.push({ ...said, box: boxOf(said, speaker, fighters, [...before, ...fresh], map) });
  }
  return fresh;
}

/** What of the shouts before is still up while a beat goes on: none that could be taken for someone else's. */
export function stillUp(shouts: readonly Shout[], beat: Beat | undefined, fighters: readonly Fighter[]): Shout[] {
  const walker = beat?.walk && fighters.find(({ id }) => id === beat.walk?.id);
  const trodden = [
    ...(walker ? [walker.at, ...beat.walk!.path].flatMap((at) => squaresOf({ ...walker, at })) : []),
    ...fighters.filter(({ id }) => beat?.came?.ids.includes(id)).flatMap(squaresOf),
  ];
  return shouts.filter(({ by, dying }) => {
    const speaker = fighters.find(({ id }) => id === by);
    // Whoever shouts again takes back what they said before.
    if (!speaker || beat?.cries?.some((cry) => cry.by === by)) return false;
    if (speaker.health !== 'dead') return true;
    // Where it fell nobody is left: once another walks in there, the words would seem to be theirs.
    return dying && !squaresOf(speaker).some(({ x, y }) => trodden.some((square) => square.x === x && square.y === y));
  });
}

/** What the enemies shout, in a bubble at each of them that goes where they go. The log says the same, so a screen reader skips it. */
export function Speech({ beat, fighters, width, height }: { beat: Beat | undefined; fighters: readonly Fighter[]; /** Of the map. */ width: number; height: number }) {
  const [shouts, setShouts] = useState<Shout[]>([]);
  // Drawn along with the beat, so that a bubble sets out together with its speaker; see walks.ts.
  const [fresh, kept] = useMemo(() => {
    const up = stillUp(shouts, beat, fighters);
    return [shoutsOf(beat, fighters, up, { width, height }), up] as const;
    // Only a new beat says something new.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat]);
  useEffect(() => {
    if (!beat) return;
    setShouts([...kept, ...fresh]);
    // Not cleared with the beat: it outlasts it.
    if (fresh.length > 0) setTimeout(() => setShouts((now) => now.filter((one) => !fresh.includes(one))), SHOUT_MS + ARRIVES_MS);
  }, [beat, kept, fresh]);
  const shown = [...stillUp(shouts, undefined, fighters).filter((one) => !beat || kept.includes(one)), ...fresh];
  return (
    <g className="map-shouts" aria-hidden="true">
      {shown.map((shout) => {
        const { key, by, text, late, dying } = shout;
        const speaker = fighters.find(({ id }) => id === by);
        if (!speaker) return null;
        const [left, top] = [speaker.at.x * CELL, speaker.at.y * CELL];
        let { box } = shout;
        // It has been carried over the edge of the map.
        if (left + box.x < 0 || top + box.y < 0 || left + box.x + box.width > width || top + box.y + box.height > height) box = boxOf(shout, speaker, fighters, [], { width, height });
        const disc = discOf({ x: 0, y: 0 }, sideOf(speaker));
        const { tip, path } = tailOf(box, disc);
        const middle = box.x + box.width / 2;
        return (
          <g key={key} className="map-speaker" data-id={by} style={{ transform: `translate(${left}px, ${top}px)` }}>
            <g className="map-speech" style={{ transformOrigin: `${tip.x}px ${tip.y}px`, '--late': `${late ? ARRIVES_MS : 0}ms` } as CSSProperties}>
              {!dying && <circle cx={disc.x} cy={disc.y} r={disc.radius + 1} />}
              <rect x={box.x} y={box.y} width={box.width} height={box.height} rx="11" />
              <path d={path} />
              <text x={middle} y={box.y + 16} className="map-speech-name">
                {speaker.name}
              </text>
              {rowsOf(text).map((row, index) => (
                <text key={index} x={middle} y={box.y + NAME_ROW + 6 + ROW * (index + 0.75)}>
                  {row}
                </text>
              ))}
            </g>
          </g>
        );
      })}
    </g>
  );
}
