import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';
import { checkSubject, extraMath, noDie, rollOutcome, rollVerdict } from '../labels.ts';
import type { LandedRoll } from '../model.ts';

const TUMBLE_MS = 800;
const TUMBLE_TICK_MS = 70;
const VISIBLE_MS = 3800;
/** Longer for a save that hurt: there is more to read. */
const VISIBLE_WITH_OUTCOME_MS = 6000;
/** Shorter in a fight, where the map waits behind it. */
const VISIBLE_IN_FIGHT_MS = 2800;

function visibleFor(check: LandedRoll): number {
  if (check.type === 'fight_roll') return VISIBLE_IN_FIGHT_MS;
  return rollOutcome(check).length > 0 ? VISIBLE_WITH_OUTCOME_MS : VISIBLE_MS;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Shows a d20 that was just rolled. The server has already decided the result;
 * the tumbling numbers are decoration and always land on what the server sent.
 */
export function DiceMoment({ check, onDone }: { check: LandedRoll | null; onDone: () => void }) {
  const [landed, setLanded] = useState(false);
  const [face, setFace] = useState(20);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!check) return;
    const still = prefersReducedMotion() || noDie(check) !== null;
    setLanded(still);
    const tumble = still
      ? undefined
      : setInterval(() => setFace(1 + Math.floor(Math.random() * 20)), TUMBLE_TICK_MS);
    const land = setTimeout(() => {
      clearInterval(tumble);
      setLanded(true);
    }, still ? 0 : TUMBLE_MS);
    const close = setTimeout(() => onDoneRef.current(), visibleFor(check));
    return () => {
      clearInterval(tumble);
      clearTimeout(land);
      clearTimeout(close);
    };
  }, [check]);

  if (!check) return null;
  const verdict = rollVerdict(check);
  const outcome = verdict === null ? 'counted' : verdict.good ? 'success' : 'failure';
  const unrolled = noDie(check);
  // Nothing is added to a Death Saving Throw.
  const bare = check.type === 'fight_roll' && check.roll === 'death';

  return (
    <div className="dice-moment">
      <button
        type="button"
        className={`dice-card${landed ? ` dice-card-${outcome}` : ''}`}
        onClick={onDone}
        aria-label={t('Zar sonucunu kapat')}
      >
        <span className="dice-who">{check.characterName}</span>
        <span className="dice-subject">{checkSubject(check)}</span>
        {check.reason && <span className="dice-reason">{check.reason}</span>}
        {!unrolled && (
          <span className="dice-row" aria-hidden="true">
            {check.rolls.map((value, index) => {
              const counted = !landed || check.rolls.indexOf(check.natural) === index;
              return (
                <span key={index} className={`d20${landed ? '' : ' d20-tumbling'}${counted ? '' : ' d20-dropped'}`}>
                  {landed ? value : face}
                </span>
              );
            })}
          </span>
        )}
        <span className="dice-math" aria-hidden={!landed}>
          {unrolled ? (
            unrolled
          ) : landed && !bare ? (
            <>
              {check.natural} {check.modifier < 0 ? '−' : '+'} {Math.abs(check.modifier)}
              {(check.extra ?? []).map(extraMath)} = <strong>{check.total}</strong>
              {'dc' in check && check.dc > 0 && ` · DC ${check.dc}`}
            </>
          ) : (
            '\u00a0'
          )}
        </span>
        <span className="dice-outcome" role="status">
          {(landed && verdict?.text) || '\u00a0'}
          {landed && rollOutcome(check).map((line) => <small key={line}>{line}</small>)}
        </span>
      </button>
    </div>
  );
}
