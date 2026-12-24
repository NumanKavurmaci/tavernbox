import { useEffect, useMemo, useRef, useState } from 'react';
import { Dice3D, settledAfter } from '../dice/Dice3D.tsx';
import { isFast, stillness } from '../pace.ts';
import { partsOf } from '../dice/tally.ts';
import { schedule, Tally, useCounted } from '../dice/Tally.tsx';
import { t } from '../i18n.ts';
import { checkMath, checkSubject, noDie, rollOutcome, rollVerdict } from '../labels.ts';
import type { LandedRoll, RollRequest } from '../model.ts';
import { playSound } from '../sound.ts';
import { RollHead, RollReasons } from './RollWords.tsx';

/** How long the finished sum stays. */
const READ_MS = 2600;
/** Longer for a save that hurt: there is more to read. */
const READ_WITH_OUTCOME_MS = 4800;
/** Shorter in a fight, where the map waits behind it. */
const READ_IN_FIGHT_MS = 1700;

function readingTime(check: LandedRoll): number {
  if (check.type === 'fight_roll') return READ_IN_FIGHT_MS;
  return rollOutcome(check).length > 0 ? READ_WITH_OUTCOME_MS : READ_MS;
}

/** A press this soon after the throw is the second half of a double press, and no wish to see the end. */
const HASTY_MS = 450;
/** At a fast table the result is only glanced at. */
const FAST_MS = 900;

/**
 * Shows a d20 that was just rolled: the die is thrown, the bonuses are added to it one by one, and
 * then it says how it went. The server has already decided all of it; the throw is decoration and
 * always lands on what the server sent. `asked` is the question it answers, whose card it goes on.
 */
export function ThrownRoll(props: { check: LandedRoll; asked: RollRequest | null; /** The card says how it went. */ onTold?: () => void; onDone: () => void }) {
  const { check, asked, onTold, onDone } = props;
  const unrolled = noDie(check);
  const parts = useMemo(() => partsOf(check), [check]);
  const contest = check.mode !== 'normal' && check.rolls.length > 1 ? check.mode : null;
  const [landed, setLanded] = useState(false);
  const [done, setDone] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const onToldRef = useRef(onTold);
  onToldRef.current = onTold;

  useEffect(() => {
    if (unrolled === null) playSound('dice');
    if (stillness() || unrolled !== null) {
      setLanded(true);
      setDone(true);
      return;
    }
    // With Advantage or Disadvantage the sum waits until one of the two dice has been chosen.
    const lands = settledAfter(check.rolls.length, contest);
    const timers = [setTimeout(() => setLanded(true), lands), setTimeout(() => setDone(true), lands + schedule(parts).at(-1)!)];
    return () => timers.forEach(clearTimeout);
  }, [check, contest, parts, unrolled]);

  useEffect(() => {
    if (!done) return;
    onToldRef.current?.();
    const close = setTimeout(() => onDoneRef.current(), isFast() ? FAST_MS : readingTime(check));
    return () => clearTimeout(close);
  }, [done, check]);

  const counted = useCounted(parts, landed, done);
  const verdict = rollVerdict(check);
  const outcome = verdict === null ? 'counted' : verdict.good ? 'success' : 'failure';
  const dice = useMemo(() => check.rolls.map((value, index) => ({ sides: 20, value, dropped: check.rolls.indexOf(check.natural) !== index })), [check]);
  // Whoever does not want to wait sees the end at the first press; the second one closes the card.
  const [thrownAt] = useState(() => performance.now());
  const skip = () => {
    if (asked && performance.now() - thrownAt < HASTY_MS) return;
    if (done) return onDone();
    setSkipped(true);
    setLanded(true);
    setDone(true);
  };

  return (
    <div className={`dice-moment${asked && !done ? ' roll-prompt' : ''}`}>
      {/* The die is the button; a press anywhere on the card does the same. */}
      <section className={`dice-card dice-landing${asked ? ' dice-asked' : ''}${done ? ` dice-card-${outcome}` : ''}`} onClick={skip}>
        {asked ? (
          <RollHead request={asked} />
        ) : (
          <>
            <span className="dice-who">{check.characterName}</span>
            <span className="dice-subject">{checkSubject(check)}</span>
            {check.reason && <span className="dice-reason">{check.reason}</span>}
          </>
        )}
        <button type="button" className="dice-row dice-skip" aria-label={done ? t('Zar sonucunu kapat') : t('Sonucu hemen göster')} autoFocus={asked !== null}>
          {unrolled ? <span className="dice-math">{unrolled}</span> : <Dice3D dice={dice} mode={skipped ? 'still' : 'thrown'} spill={150} dramatic contest={contest} tossed={asked !== null} />}
        </button>
        {!unrolled && <Tally base={check.natural} parts={parts} counted={counted} total={check.total} landed={landed} />}
        {asked && <RollReasons request={asked} />}
        {'dc' in check && check.dc > 0 && !unrolled && <span className="dice-math">{t('Zorluk Derecesi {dc}', { dc: check.dc })}</span>}
        <span className="dice-outcome" role="status">
          {done && !unrolled && 'dc' in check && <span className="visually-hidden">{checkMath(check)}</span>}
          {(done && verdict?.text) || '\u00a0'}
          {done && rollOutcome(check).map((line) => <small key={line}>{line}</small>)}
        </span>
      </section>
    </div>
  );
}
