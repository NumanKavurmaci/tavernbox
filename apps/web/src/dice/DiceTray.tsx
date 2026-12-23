import { useEffect, useMemo, useState } from 'react';
import type { GameEvent } from '@dnd/shared';
import { t } from '../i18n.ts';
import { stillness } from '../pace.ts';
import { Dice3D, THROW_MS, type Die } from './Dice3D.tsx';
import { schedule, Tally, useCounted } from './Tally.tsx';
import { playSound } from '../sound.ts';
import type { Part } from './tally.ts';

type Rolled = Extract<GameEvent, { type: 'dice_roll' }>;
/** More dice than this would be too small to read; the sum still counts them all. */
const MOST = 12;

/** The table in the dice tab: the last free roll, thrown when it arrives. */
export function DiceTray({ events }: { events: readonly GameEvent[] }) {
  const last = events.findLast((event): event is Rolled => event.type === 'dice_roll');
  // What was rolled before the tab was opened lies there already.
  const [before] = useState(last?.seq);
  if (!last) {
    return (
      <div className="dice-tray">
        <Dice3D dice={READY} radius={40} mode="turning" />
      </div>
    );
  }
  return <Thrown key={last.seq} roll={last} old={last.seq === before} />;
}

const READY = [{ sides: 20, value: 20 }];

function Thrown({ roll, old }: { roll: Rolled; old: boolean }) {
  const { terms, modifier, total, expression } = roll.result;
  const dice = useMemo(() => terms.flatMap(({ sides, rolls }) => rolls.map((value): Die => ({ sides, value }))), [terms]);
  const parts = useMemo((): Part[] => (modifier === 0 ? [] : [{ label: 'Bonus', value: modifier }]), [modifier]);
  const [landed, setLanded] = useState(old || stillness());
  const [done, setDone] = useState(old || stillness());
  useEffect(() => {
    if (old) return;
    playSound('dice');
    if (stillness()) return;
    const timers = [setTimeout(() => setLanded(true), THROW_MS + 150), setTimeout(() => setDone(true), THROW_MS + 150 + schedule(parts).at(-1)!)];
    return () => timers.forEach(clearTimeout);
  }, [old, parts]);
  const counted = useCounted(parts, landed, done);
  const radius = dice.length > 6 ? 20 : dice.length > 2 ? 27 : 40;
  return (
    <div className="dice-tray">
      <small className="hint">
        {roll.actor}: {expression}
      </small>
      <span className="dice-tray-dice">
        {dice.slice(0, MOST).map((die, index) => (
          <Dice3D key={index} dice={[die]} radius={radius} spill={70} mode={old ? 'still' : 'thrown'} dramatic={dice.length === 1} />
        ))}
        {dice.length > MOST && <small className="hint">+{dice.length - MOST}</small>}
      </span>
      <Tally base={total - modifier} parts={parts} counted={counted} total={total} landed={landed} />
      <span className="visually-hidden" role="status">
        {done && t('{expression}: toplam {total}', { expression, total })}
      </span>
    </div>
  );
}
