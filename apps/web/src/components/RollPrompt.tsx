import { useEffect, useState } from 'react';
import { spellIcon } from '../battle/actionIcons.ts';
import { castPrice } from '../casting.ts';
import { Dice3D } from '../dice/Dice3D.tsx';
import { rememberBonuses } from '../dice/tally.ts';
import { featureIcon } from '../featureIcons.ts';
import { t, tx } from '../i18n.ts';
import { plainDamage, reasonName, rollReason, rollSubject, signed } from '../labels.ts';
import type { GameView, RollRequest } from '../model.ts';
import { ownRoll } from '../useHeldResult.ts';
import { DiceMoment } from './DiceMoment.tsx';
import { Icon } from './Icon.tsx';

const READY = [{ sides: 20, value: 20 }];
const READY_TWICE = [...READY, { sides: 20, value: 13 }];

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
  // The table shows the dice of the character this player speaks for; those of their other ones land here.
  // The die that just landed is looked at before the next question.
  const landing = ownRoll(game);
  return (
    <>
      <Question game={game} waiting={landing !== null} />
      <DiceMoment check={landing?.spare ? landing.roll : null} {...(game.tellResult ? { onTold: game.tellResult } : {})} onDone={game.dismissCheck} />
    </>
  );
}

/** One press casts a spell that adds a die to the roll the game waits for; the server then asks for that roll anew. */
function HelpButtons({ game }: { game: GameView }) {
  const { rollHelp = [], helpRoll } = game;
  const [asked, setAsked] = useState<GameView['rollHelp'] | null>(null);
  if (!helpRoll || rollHelp.length === 0) return null;
  // A refused spell brings an error and no new roll.
  const closed = (asked === rollHelp && !game.error) || game.status !== 'open';
  return (
    <div className="roll-help">
      {rollHelp.map((help) => {
        const caster = game.party.find((member) => member.id === help.casterId);
        const price = castPrice({}, help.slotLevels.length > 0 ? Math.min(...help.slotLevels) : null);
        return (
          <button
            key={`${help.casterId}:${help.spell}`}
            type="button"
            className="ghost small"
            disabled={closed}
            onClick={() => {
              setAsked(rollHelp);
              helpRoll(help);
            }}
          >
            <Icon name={spellIcon(help.spell)} />
            <span>
              <strong>{t('{spell} ile yardım et', { spell: help.name })}</strong>
              <small>{[caster && !caster.isMe && caster.name, price].filter(Boolean).join(' · ')}</small>
            </span>
            <strong>{plainDamage(help.dice)}</strong>
          </button>
        );
      })}
    </div>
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
      <div className="roll-wait">
        <p role="status">
          <Icon name="dice" />
          <span>{tx('{characterName} zar atıyor: {request}', { characterName: <strong>{request.characterName}</strong>, request: rollSubject(request) })}</span>
        </p>
        <HelpButtons game={game} />
      </div>
    );
  }
  if (waiting) return null;

  const again = request.kind === 'inspiration';
  const closed = answered === request || game.status !== 'open';
  const answer = (accept: boolean) => {
    setAnswered(request);
    rememberBonuses(request);
    answerRoll?.(request.characterId, accept);
  };
  // Whose move forced a save says something; nobody forces a Death Saving Throw or an attack of one's own.
  const forcedBy = request.roll === 'save' || request.roll === 'check' ? request.actor : undefined;
  const reason = [forcedBy, rollReason(request)].filter(Boolean).join(' · ');
  // Where there are reasons for both, they cancel out and one die is rolled.
  const contest = request.advantage.length > 0 === request.disadvantage.length > 0 ? null : request.advantage.length > 0 ? 'advantage' : 'disadvantage';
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
            <Dice3D dice={[{ sides: 20, value: request.failed.natural }]} radius={26} mode="still" />
            <span>
              {request.roll === 'attack'
                ? tx('Toplam {total}: ıska.', { total: <strong>{request.failed.total}</strong> })
                : tx('Toplam {total}: başarısız.', { total: <strong>{request.failed.total}</strong> })}
            </span>
          </p>
        )}
        {(request.bonuses.length > 0 || reasons.length > 0) && (
          <ul className="roll-parts">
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
        <HelpButtons game={game} />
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
            <Dice3D dice={contest ? READY_TWICE : READY} radius={26} mode="turning" contest={contest} />
            {t('Zar at')}
          </button>
        )}
        {left !== null && <small className="roll-left">{again ? t('{left} saniye içinde seçmezsen sunucu karar verir.', { left }) : t('{left} saniye içinde atmazsan sunucu atar.', { left })}</small>}
      </section>
    </div>
  );
}
