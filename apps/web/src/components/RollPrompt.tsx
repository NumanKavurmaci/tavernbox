import { useEffect, useRef, useState } from 'react';
import { changeLook } from '../appearance.ts';
import { spellIcon } from '../battle/actionIcons.ts';
import { castPrice } from '../casting.ts';
import { Dice3D, THROW_MS } from '../dice/Dice3D.tsx';
import { stillness } from '../pace.ts';
import { askedParts, rememberBonuses } from '../dice/tally.ts';
import { AskedParts } from '../dice/Tally.tsx';
import { featureIcon } from '../featureIcons.ts';
import { t, tx } from '../i18n.ts';
import { plainDamage, rollSubject } from '../labels.ts';
import type { GameView, RollRequest } from '../model.ts';
import { playSound } from '../sound.ts';
import { isMyRoll, rollsItself } from '../useQuietDice.ts';
import { useSecondsLeft } from '../useSecondsLeft.ts';
import { ThrownRoll } from './DiceMoment.tsx';
import { Icon } from './Icon.tsx';
import { automaticLook } from './Automatics.tsx';
import { ReactionQuestion } from './ReactionPrompt.tsx';
import { RollHead, RollReasons } from './RollWords.tsx';

const READY = [{ sides: 20, value: 20 }];
const READY_TWICE = [...READY, { sides: 20, value: 13 }];

/** How long the card waits for a result after the press, before it makes way for the table. */
const RESULT_WAIT_MS = 2500;

/**
 * One card for a d20 from the question to the answer: it says what the roll is for, its die is
 * pressed to throw it, and the same die lands and is counted there. The others at the table see
 * whom they wait for.
 */
export function RollPrompt({ game }: { game: GameView }) {
  const { rollRequest: request = null } = game;
  const landing = game.landing ?? null;
  // What was asked stays on the card until its result has been read.
  const [sent, setSent] = useState<RollRequest | null>(null);
  const landed = useRef(false);
  if (landing) landed.current = true;
  const told = landed.current && !landing;
  const falling = landing !== null;
  useEffect(() => {
    if (falling) return;
    if (landed.current) {
      landed.current = false;
      setSent(null);
    } else if (sent && sent !== request) {
      const timer = setTimeout(() => setSent(null), RESULT_WAIT_MS);
      return () => clearTimeout(timer);
    }
    return;
  }, [falling, sent, request]);

  const mine = request !== null && isMyRoll(game, request);
  const asked = mine ? (game.quietDice && rollsItself(game, request) ? null : request) : told ? null : sent;
  // The die that just landed is looked at before the next question.
  const shown = landing?.roll ?? asked;
  // Another roll starts over from the first frame.
  const turns = useRef({ last: shown, count: 0 });
  if (turns.current.last !== shown) turns.current = { last: shown, count: turns.current.count + 1 };

  return (
    <>
      {request && !mine && <Waiting game={game} request={request} />}
      {landing ? (
        <ThrownRoll
          key={turns.current.count}
          check={landing.roll}
          asked={sent?.characterId === landing.roll.characterId ? sent : null}
          {...(game.tellResult ? { onTold: game.tellResult } : {})}
          onDone={game.dismissCheck}
        />
      ) : (
        asked && <Question key={turns.current.count} game={game} request={asked} thrown={asked === sent || (sent?.askId !== undefined && sent.askId === asked.askId)} fresh={sent !== null} onThrow={setSent} />
      )}
    </>
  );
}

/** Who else has not rolled yet, where everybody does at the same time. */
const names = (request: RollRequest): string => [request.characterName, ...(request.others ?? [])].join(', ');

function Waiting({ game, request }: { game: GameView; request: RollRequest }) {
  const { reaction } = request;
  // What an enemy could do is between the game and its Game Master.
  if (request.kind === 'reaction' && !reaction) {
    return (
      <div className="roll-wait">
        <p role="status">
          <Icon name="dice" />
          <span>{t('GM karar veriyor.')}</span>
        </p>
      </div>
    );
  }
  return (
    <div className="roll-wait">
      <p role="status">
        <Icon name={reaction ? automaticLook(reaction.id).icon : 'dice'} />
        <span>
          {reaction
            ? tx('{characterName} karar veriyor: {feature}', { characterName: <strong>{request.characterName}</strong>, feature: automaticLook(reaction.id).name })
            : request.others
              ? tx('Zar atması beklenenler: {names}. {request}', { names: <strong>{names(request)}</strong>, request: rollSubject(request) })
            : tx('{characterName} zar atıyor: {request}', { characterName: <strong>{request.characterName}</strong>, request: rollSubject(request) })}
        </span>
      </p>
      <HelpButtons game={game} />
    </div>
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

function Question({ game, request, thrown, fresh, onThrow }: { game: GameView; request: RollRequest; /** The die has left the hand; its result is on the way. */ thrown: boolean; /** It answers a throw made on this card a moment ago. */ fresh: boolean; onThrow: (request: RollRequest) => void }) {
  const left = useSecondsLeft(thrown ? null : (game.rollDeadline ?? null));
  // One press is one answer; the next question is a new request.
  const [answered, setAnswered] = useState(false);
  const closed = thrown || answered || game.status !== 'open';
  const again = request.kind === 'inspiration';
  // A throw that failed is seen to land before it is asked whether to roll again.
  const [rolling, setRolling] = useState(() => again && fresh && !stillness());
  const [mode] = useState<'thrown' | 'still'>(rolling ? 'thrown' : 'still');
  useEffect(() => {
    if (!rolling) return;
    playSound('dice');
    const timer = setTimeout(() => setRolling(false), THROW_MS + 200);
    return () => clearTimeout(timer);
  }, [rolling]);
  const answer = (accept: boolean) => {
    // Without a dice screen no result comes back to this card.
    if (accept && !game.quietDice && !request.reaction) onThrow(request);
    else setAnswered(true);
    if (!request.reaction) rememberBonuses(request);
    game.answerRoll?.(request.characterId, accept);
  };
  // Where there are reasons for both, they cancel out and one die is rolled.
  const contest = request.advantage.length > 0 === request.disadvantage.length > 0 ? null : request.advantage.length > 0 ? 'advantage' : 'disadvantage';
  const parts = askedParts(request);
  if (request.reaction) {
    return (
      <div className="dice-moment roll-prompt">
        <section className="dice-card" role="dialog" aria-label={request.reaction.name ?? automaticLook(request.reaction.id).name}>
          <ReactionQuestion request={request} reaction={request.reaction} foe={game.gm !== undefined} closed={closed} onAnswer={answer} />
          <small className="roll-left">{left === null ? '\u00a0' : t('{left} saniye içinde seçmezsen kullanılmaz.', { left })}</small>
        </section>
      </div>
    );
  }

  return (
    <div className="dice-moment roll-prompt">
      <section className="dice-card" role="dialog" aria-label={again ? 'Heroic Inspiration' : t('Zar at')}>
        <RollHead request={request} />
        {again && !thrown ? (
          <>
            <span className="dice-row">
              <Dice3D dice={[{ sides: 20, value: request.failed?.natural ?? 1 }]} mode={mode} spill={150} tossed />
            </span>
            {request.failed && (
              <p className={`roll-failed${rolling ? ' roll-later' : ''}`}>
                {request.roll === 'attack'
                  ? tx('Toplam {total}: ıska.', { total: <strong>{request.failed.total}</strong> })
                  : tx('Toplam {total}: başarısız.', { total: <strong>{request.failed.total}</strong> })}
              </p>
            )}
          </>
        ) : (
          <button type="button" className="dice-row roll-button" aria-label={t('Zar at')} aria-disabled={closed} onClick={() => !closed && answer(true)} autoFocus>
            <Dice3D dice={contest ? READY_TWICE : READY} mode="turning" contest={contest} />
            <span className="roll-hint">{thrown ? '\u00a0' : t('Atmak için zara bas')}</span>
          </button>
        )}
        {parts.length > 0 && <AskedParts parts={parts} />}
        <RollReasons request={request} />
        {!thrown && <HelpButtons game={game} />}
        {request.others && <small className="hint">{t('Herkes aynı anda atıyor. Beklenenler: {names}.', { names: request.others.join(', ') })}</small>}
        {again && !thrown && (
          <div className={`roll-answers${rolling ? ' roll-later' : ''}`}>
            <button type="button" disabled={closed || rolling} onClick={() => answer(true)}>
              <Icon name={featureIcon('heroic-inspiration')} />
              {t('Heroic Inspiration ile yeniden at')}
            </button>
            <button type="button" className="ghost" disabled={closed || rolling} onClick={() => answer(false)}>
              {t('Böyle kalsın')}
            </button>
          </div>
        )}
        <small className="roll-left">
          {left === null ? '\u00a0' : again ? t('{left} saniye içinde seçmezsen sunucu karar verir.', { left }) : t('{left} saniye içinde atmazsan sunucu atar.', { left })}
        </small>
        {!thrown && rollsItself(game, request) && (
          <button type="button" className="link roll-quiet" onClick={() => changeLook({ fightDice: 'hide' })}>
            {t('Savaşta bu ekranı gösterme')}
          </button>
        )}
      </section>
    </div>
  );
}
