import { MAX_ACTION_LENGTH, type GameEvent } from '@dnd/shared';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { locale, t, tx } from '../i18n.ts';
import { checkMath, checkTitle } from '../labels.ts';
import type { GameView, PartyMember } from '../model.ts';
import { sceneImage, TABLE_SCENE } from '../scenes.ts';
import { useDictation } from '../useDictation.ts';
import { CombatPanel } from './Combat.tsx';
import { classIcon, Icon } from './Icon.tsx';

/** The language players speak into the microphone. */
const DICTATION_LANGUAGE = locale();

/** Adds dictated words after what was already in the box, within the action length limit. */
function withSpoken(base: string, spoken: string): string {
  const head = base.trimEnd();
  const tail = spoken.trim();
  return (head && tail ? `${head} ${tail}` : head || tail).slice(0, MAX_ACTION_LENGTH);
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
  );
}

export function Story(props: { game: GameView; name: string; onCreate?: () => void; onChooseScenario?: () => void }) {
  const { game, name, onCreate, onChooseScenario } = props;
  const endRef = useRef<HTMLDivElement>(null);
  const entries = game.events.filter((event) => event.type !== 'dice_roll');
  const picture = game.sceneImage ?? sceneImage(TABLE_SCENE);
  // Until someone acts or the GM speaks, the panel says what to do next instead of standing empty.
  const quiet = !game.gmBusy && !game.events.some((event) => event.type === 'narration' || event.type === 'player_action');
  const hasCharacter = game.party.some((member) => member.isMe);
  const firstCharacter = game.party.length === 0 ? onCreate : undefined;

  useEffect(() => {
    // Only the story itself scrolls; on a phone the page would jump away from the battle map.
    const box = endRef.current?.parentElement;
    box?.scrollTo({ top: box.scrollHeight });
  }, [entries.length, game.draft, game.gmBusy]);

  return (
    <section className="panel story" aria-label={t('Sahne')}>
      <div
        className="story-backdrop"
        style={picture ? { backgroundImage: `url("${picture}")` } : undefined}
        aria-hidden="true"
      />
      <div className="story-scroll" aria-live="polite">
        {entries.map((event) => (
          <StoryEntry
            key={event.seq}
            event={event}
            party={game.party}
            mine={event.type === 'player_action' && event.actor === name}
          />
        ))}
        {game.gmBusy && (
          <article className="entry narration draft">
            <span className="entry-who">GM</span>
            {game.draft ? <Paragraphs text={game.draft} /> : <p className="thinking">{t('GM düşünüyor…')}</p>}
          </article>
        )}
        {quiet && firstCharacter && (
          <div className="next-step">
            <h2>{t('Masa boş')}</h2>
            <p>{t('Macera, ilk karakterle başlar. Kendin oluşturabilir ya da hazır birini seçebilirsin.')}</p>
            <button type="button" disabled={game.status !== 'open'} onClick={firstCharacter}>
              {t('Karakter oluştur')}
            </button>
          </div>
        )}
        {quiet && hasCharacter && game.scene === null && onChooseScenario && (
          <div className="next-step">
            <h2>{t('Macera nerede başlasın?')}</h2>
            <p>{t('Bir senaryo seç, GM açılış sahnesini anlatsın. Ya da aşağıya ne yaptığını yaz, serbest oynayın.')}</p>
            <button type="button" onClick={onChooseScenario}>
              {t('Senaryo seç')}
            </button>
          </div>
        )}
        {quiet && hasCharacter && (game.scene !== null || !onChooseScenario) && entries.length === 0 && (
          <p className="empty">{t('Henüz bir şey olmadı. Karakterinin ne yaptığını yaz, GM oradan devam etsin.')}</p>
        )}
        <div ref={endRef} />
      </div>
      {game.combat && <CombatPanel game={game} combat={game.combat} />}
      {!firstCharacter && <ActionBar game={game} {...(onCreate ? { onCreate } : {})} />}
    </section>
  );
}

function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </>
  );
}

/** Who an action belongs to: the character when the player has picked one, otherwise the player. */
function actionWho(event: Extract<GameEvent, { type: 'player_action' }>, party: readonly PartyMember[]): string {
  const character = event.characterId ? party.find((member) => member.id === event.characterId) : undefined;
  return character && character.name !== event.actor ? `${character.name} (${event.actor})` : event.actor;
}

function StoryEntry({ event, party, mine }: { event: GameEvent; party: readonly PartyMember[]; mine: boolean }) {
  switch (event.type) {
    case 'narration':
      return (
        <article className="entry narration">
          <span className="entry-who">GM</span>
          <Paragraphs text={event.text} />
        </article>
      );
    case 'player_action':
      return (
        <article className={`entry action${mine ? ' action-mine' : ''}`}>
          <span className="entry-who">{actionWho(event, party)}</span>
          <p>{event.text}</p>
        </article>
      );
    case 'ability_check':
    case 'saving_throw':
      return (
        <article className={`entry check ${event.success ? 'success' : 'failure'}`}>
          <span className="check-title">{checkTitle(event)}</span>
          <span className="check-math">{checkMath(event)}</span>
          <strong>{event.success ? t('Başarılı') : t('Başarısız')}</strong>
          {event.reason && <span className="check-reason">{event.reason}</span>}
        </article>
      );
    case 'combat':
      return event.lines.length === 0 ? null : (
        <article className="entry rules" lang="en">
          {event.lines.map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </article>
      );
    case 'character':
      return (
        <article className="entry rules" lang="en">
          <p>{event.text}</p>
        </article>
      );
    case 'dice_roll':
      return null;
  }
}

/** Asks which character this player speaks for, while they have none. */
function CharacterPicker({ game, onCreate }: { game: GameView; onCreate?: () => void }) {
  const { claim } = game;
  if (!claim) return null;
  return (
    <div className="picker" role="group" aria-label={t('Karakter seçimi')}>
      <span className="entry-who">{t('Kimi oynuyorsun?')}</span>
      <div className="picker-list">
        {onCreate && (
          <button type="button" className="ghost picker-option" disabled={game.status !== 'open'} onClick={onCreate}>
            <Icon name="adventurer" />
            <span>
              <strong>{t('Yeni karakter')}</strong>
              <small>{t('Kendin oluştur ya da hazır birini seç')}</small>
            </span>
          </button>
        )}
        {game.party.map((member) => (
          <button
            key={member.id}
            type="button"
            className="ghost picker-option"
            disabled={member.player !== null || game.status !== 'open'}
            onClick={() => claim(member.id)}
          >
            <Icon name={classIcon(member.className)} />
            <span>
              <strong>{member.name}</strong>
              <small>
                {member.player ? t('Oynayan: {player}', { player: member.player }) : `${member.species} ${member.className} ${member.level}`}
                {!member.player && !member.mine && t(' · sahibi şu an yok, onun yerine oynarsın')}
              </small>
            </span>
          </button>
        ))}
      </div>
      {game.partyFull && game.removeCharacter && (
        <p className="hint">{t('Parti dolu. Yeni bir karakter için önce grup şeridini genişletip birini çıkar.')}</p>
      )}
    </div>
  );
}

function ActionBar({ game, onCreate }: { game: GameView; onCreate?: () => void }) {
  const [text, setText] = useState('');
  const connected = game.status === 'open';
  const myAction = game.round?.myAction ?? null;
  const canAct = connected && !game.gmBusy && myAction === null;
  const canSend = canAct && text.trim().length > 0;
  const { suggestions, act } = game;

  // Dictation writes into the box; the player still reads, fixes and sends it.
  const spokenBaseRef = useRef('');
  const dictation = useDictation(DICTATION_LANGUAGE, (spoken) => setText(withSpoken(spokenBaseRef.current, spoken)));
  const toggleDictation = () => {
    if (dictation.listening) {
      dictation.stop();
    } else {
      spokenBaseRef.current = text;
      dictation.start();
    }
  };

  const submit = () => {
    if (canSend && act(text.trim())) {
      dictation.stop();
      setText('');
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  // Keys 1-4 pick a suggested action, unless the player is typing somewhere.
  useEffect(() => {
    if (!canAct || suggestions.length === 0) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || isTyping(event.target)) return;
      const suggestion = suggestions[Number(event.key) - 1];
      if (suggestion) {
        event.preventDefault();
        act(suggestion.text);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canAct, suggestions, act]);

  const needsCharacter =
    game.claim !== undefined && (game.party.length > 0 || onCreate !== undefined) && !game.party.some((member) => member.isMe);

  // Without a character there is nobody to act for, so the box waits until one is picked.
  if (needsCharacter) {
    return (
      <div className="actionbar">
        <CharacterPicker game={game} {...(onCreate ? { onCreate } : {})} />
      </div>
    );
  }

  return (
    <div className="actionbar">
      {game.round && (
        <p className="round" role="status">
          <span>{tx('{submitted}/{total} oyuncu eylemini gönderdi', { submitted: game.round.submitted, total: game.round.total })}</span>
          {myAction !== null && game.proceed && (
            <button type="button" className="ghost small" onClick={game.proceed}>
              {t('Beklemeden devam et')}
            </button>
          )}
        </p>
      )}

      {myAction !== null ? (
        <div className="sent">
          <span className="entry-who">{t('Eylemin gönderildi')}</span>
          <p>{myAction}</p>
          {game.retract && (
            <button type="button" className="ghost small" onClick={game.retract}>
              {t('Değiştir')}
            </button>
          )}
        </div>
      ) : (
        <>
          {suggestions.length > 0 && (
            <div className="suggestions" role="group" aria-label={t('GM’in önerdiği eylemler')}>
              {suggestions.map((suggestion, index) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="suggestion"
                  disabled={!canAct}
                  onClick={() => act(suggestion.text)}
                >
                  <kbd aria-hidden="true">{index + 1}</kbd>
                  {suggestion.text}
                </button>
              ))}
            </div>
          )}
          <form
            className={`composer${game.combat ? ' composer-inline' : ''}`}
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label htmlFor="action" className="visually-hidden">
              {t('Karakterin ne yapıyor?')}
            </label>
            <textarea
              id="action"
              rows={game.combat ? 1 : 2}
              value={text}
              maxLength={MAX_ACTION_LENGTH}
              placeholder={
                game.gmBusy
                  ? t('GM anlatıyor…')
                  : suggestions.length > 0
                    ? t('Ya da karakterinin ne yaptığını kendin yaz')
                    : t('Karakterin ne yapıyor?')
              }
              disabled={!connected}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={onKeyDown}
            />
            {dictation.error && (
              <p className="dictation-error" role="alert">
                {dictation.error}
              </p>
            )}
            <div className="composer-row">
              <span className={`hint${dictation.listening ? ' hint-live' : ''}`}>
                {dictation.listening
                  ? t('Dinliyorum… Bitirince mikrofona tekrar bas.')
                  : text.length > MAX_ACTION_LENGTH * 0.8
                    ? `${text.length}/${MAX_ACTION_LENGTH}`
                    : t('Enter gönderir, Shift+Enter satır atlar')}
              </span>
              <div className="composer-buttons">
                <button
                  type="button"
                  className={`ghost mic${dictation.listening ? ' mic-on' : ''}`}
                  disabled={!connected || !dictation.supported}
                  aria-pressed={dictation.listening}
                  aria-label={dictation.listening ? t('Dinlemeyi durdur') : t('Sesle yaz')}
                  title={
                    dictation.supported
                      ? dictation.listening
                        ? t('Dinlemeyi durdur')
                        : t('Sesle yaz: söylediğin kutuya yazılır')
                      : t('Bu tarayıcı konuşma tanımayı desteklemiyor (Chrome ya da Safari gerekir)')
                  }
                  onClick={toggleDictation}
                >
                  <Icon name="microphone" />
                </button>
                <button type="submit" disabled={!canSend}>
                  {t('Gönder')}
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
