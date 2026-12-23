import { useEffect, useState } from 'react';
import { signed } from '../labels.ts';
import { stillness } from '../pace.ts';
import { Dice3D, THROW_MS } from './Dice3D.tsx';
import type { askedParts, Part } from './tally.ts';

const BEFORE_MS = 260;
const EACH_MS = 520;
/** A bonus that is a die of its own is thrown first. */
const WITH_DIE_MS = THROW_MS + 250;

/** When each part counts, in ms after the d20 has landed; the last entry is when the sum is done. */
export function schedule(parts: readonly Part[]): number[] {
  let at = BEFORE_MS;
  const counted = parts.map(({ sides }) => (at += sides ? WITH_DIE_MS : EACH_MS));
  return [...counted, at + (parts.length > 0 ? 200 : 0)];
}

/** How many of the parts are in the sum by now. */
export function useCounted(parts: readonly Part[], landed: boolean, done: boolean): number {
  const [counted, setCounted] = useState(0);
  useEffect(() => {
    setCounted(0);
    if (!landed) return;
    const timers = schedule(parts).slice(0, -1).map((at, index) => setTimeout(() => setCounted(index + 1), at));
    return () => timers.forEach(clearTimeout);
  }, [parts, landed]);
  return done || (landed && stillness()) ? parts.length : counted;
}

/** The sum under the dice: it starts at what the die shows, and every bonus rises into it. */
export function Tally({ base, parts, counted, total, landed }: { base: number; parts: readonly Part[]; counted: number; total: number; landed: boolean }) {
  // The last number is the server's, whatever a special rule did to the die.
  const sum = counted === parts.length ? total : parts.slice(0, counted).reduce((so, { value }) => so + value, base);
  return (
    <span className="tally" aria-hidden="true">
      <span className="tally-sum">
        <b key={counted} className={landed && counted > 0 ? 'tally-bump' : undefined}>
          {landed ? sum : '\u00a0'}
        </b>
        {counted > 0 && <i key={`+${counted}`}>{signed(parts[counted - 1]!.value)}</i>}
      </span>
      {parts.length > 0 && (
        <span className="tally-parts">
          {parts.map((part, index) => (
            <span key={index} className={`tally-part${landed && index < counted ? ' tally-in' : ''}`}>
              {part.sides ? (
                <span className="tally-die">
                  {landed && index <= counted && <Dice3D dice={[{ sides: part.sides, value: Math.abs(part.value) }]} radius={17} spill={34} mode={index < counted ? 'still' : 'thrown'} tone="gold" />}
                </span>
              ) : null}
              <strong>{part.sides && index >= counted ? `d${part.sides}` : signed(part.value)}</strong>
              <small>{part.label}</small>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

/** The same places before the throw: what will be added, waiting beside the die. */
export function AskedParts({ parts }: { parts: ReturnType<typeof askedParts> }) {
  return (
    <span className="tally-parts">
      {parts.map(({ label, text, sides }, index) => (
        <span key={index} className="tally-part tally-asked">
          {sides ? (
            <span className="tally-die">
              <Dice3D dice={[{ sides, value: sides }]} radius={17} mode="still" tone="gold" />
            </span>
          ) : null}
          <strong>{text}</strong>
          <small>{label}</small>
        </span>
      ))}
    </span>
  );
}
