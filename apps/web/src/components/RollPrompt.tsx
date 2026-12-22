import { useEffect, useState } from 'react';
import { featureIcon } from '../featureIcons.ts';
import { t, tx } from '../i18n.ts';
import { plainDamage, reasonName, rollReason, rollSubject, signed } from '../labels.ts';
import type { GameView, RollRequest } from '../model.ts';
import { DiceMoment } from './DiceMoment.tsx';
import { Icon } from './Icon.tsx';

/** The server's clock may run ahead of this one; no roll waits longer than this. */
const LONGEST_WAIT_S = 120;

/** Seconds until the server rolls by itself, or null when it did not say. */
function useSecondsLeft(deadline: number | null): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (deadline === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? null : Math.min(LONGEST_WAIT_S, Math.max(0, Math.ceil((deadline - now) / 1000)));
}

/**
 * The roll the game waits for. Its player gets a card to roll the die on, or to
 * spend Heroic Inspiration on one that failed; the others see whom they wait for.
 */
export function RollPrompt({ game }: { game: GameView }) {
  const { liveCheck, party } = game;
  const roller = liveCheck && party.find((member) => member.id === liveCheck.characterId);
  // The table shows the dice of the character this player speaks for; those of their other ones land here.
  const spare = roller?.mine && !roller.isMe && party.some((member) => member.isMe) ? liveCheck : null;
  // The die that just landed is looked at before the next question.
  const landing = spare !== null || roller?.isMe === true;
  return (
    <>
      <Question game={game} waiting={landing} />
      <DiceMoment check={spare} onDone={game.dismissCheck} />
    </>
  );
}

function Question({ game, waiting }: { game: GameView; waiting: boolean }) {
  const { rollRequest: request = null, answerRoll } = game;
  const left = useSecondsLeft(request ? (game.rollDeadline ?? null) : null);
  // One press is one answer; the next question is a new request.
  const [answered, setAnswered] = useState<RollRequest | null>(null);
  if (!request) return null;

  const mine = answerRoll !== undefined && game.party.some((member) => member.id === request.characterId && (member.mine || member.isMe));
  if (!mine) {
    return (
      <p className="roll-wait" role="status">
        <Icon name="dice" />
        <span>{tx('{characterName} zar atıyor: {request}', { characterName: <strong>{request.characterName}</strong>, request: rollSubject(request) })}</span>
      </p>
    );
  }
  if (waiting) return null;

  const again = request.kind === 'inspiration';
  const closed = answered === request || game.status !== 'open';
  const answer = (accept: boolean) => {
    setAnswered(request);
    answerRoll?.(request.characterId, accept);
  };
  // Whose move forced a save says something; nobody forces a Death Saving Throw or an attack of one's own.
  const forcedBy = request.roll === 'save' || request.roll === 'check' ? request.actor : undefined;
  const reason = [forcedBy, rollReason(request)].filter(Boolean).join(' · ');
  const reasons = [
    ...request.advantage.map((reason) => ({ mode: 'Advantage', reason })),
    ...request.disadvantage.map((reason) => ({ mode: 'Disadvantage', reason })),
  ];

  return (
    <div className="dice-moment roll-prompt">
      <section className="dice-card" role="dialog" aria-label={again ? 'Heroic Inspiration' : t('Zar at')}>
        <span className="dice-who">{request.characterName}</span>
        <span className="dice-subject">{rollSubject(request)}</span>
        {reason && <span className="dice-reason">{reason}</span>}
        {again && request.failed && (
          <p className="roll-failed">
            <span className="d20 d20-dropped" aria-hidden="true">
              {request.failed.natural}
            </span>
            <span>
              {request.roll === 'attack'
                ? tx('Toplam {total}: ıska.', { total: <strong>{request.failed.total}</strong> })
                : tx('Toplam {total}: başarısız.', { total: <strong>{request.failed.total}</strong> })}
            </span>
          </p>
        )}
        {(request.bonuses.length > 0 || reasons.length > 0) && (
          <ul className="roll-parts" lang="en">
            {request.bonuses.map((bonus, index) => (
              <li key={index}>
                <span>{reasonName(bonus.label)}</span>
                <strong>{bonus.dice ? plainDamage(bonus.dice) : signed(bonus.value ?? 0)}</strong>
              </li>
            ))}
            {reasons.map(({ mode, reason }) => (
              <li key={`${mode}:${reason}`}>
                <span>{reasonName(reason)}</span>
                <strong>{mode}</strong>
              </li>
            ))}
          </ul>
        )}
        {again ? (
          <div className="roll-answers">
            <button type="button" disabled={closed} onClick={() => answer(true)} autoFocus>
              <Icon name={featureIcon('heroic-inspiration')} />
              {t('Heroic Inspiration ile yeniden at')}
            </button>
            <button type="button" className="ghost" disabled={closed} onClick={() => answer(false)}>
              {t('Böyle kalsın')}
            </button>
          </div>
        ) : (
          <button type="button" className="roll-button" disabled={closed} onClick={() => answer(true)} autoFocus>
            <span className="d20" aria-hidden="true">
              d20
            </span>
            {t('Zar at')}
          </button>
        )}
        {left !== null && <small className="roll-left">{again ? t('{left} saniye içinde seçmezsen sunucu karar verir.', { left }) : t('{left} saniye içinde atmazsan sunucu atar.', { left })}</small>}
      </section>
    </div>
  );
}
