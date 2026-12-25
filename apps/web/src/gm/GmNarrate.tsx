import { MAX_NARRATION_LENGTH } from '@dnd/shared';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icon.tsx';
import { locale, t } from '../i18n.ts';
import type { GameView, GmDesk } from '../model.ts';
import { useGrow } from '../useGrow.ts';
import { useDictation } from '../useDictation.ts';

const MOST_OPTIONS = 8;

/** Sent on the window with a text for the GM's box: the GM screen puts a scenario's own words there. */
export const GM_DRAFT_EVENT = 'tavernbox-gm-draft';

/** The Game Master's box under the story: what is told goes to everyone, with next steps for the players: a line that starts with a character's name and a colon goes to that player alone. */
export function GmNarrate({ game, gm, typed }: { game: GameView; gm: GmDesk; /** Kept while a fight or a side screen takes the box away. */ typed: { current: string } }) {
  const [text, setTextState] = useState(typed.current);
  const [offering, setOffering] = useState(false);
  const [options, setOptions] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useGrow(box, text);
  /** What the players said that this is the answer to; with nothing chosen it answers all of it. */
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const said = gm.inbox.filter((item) => item.kind === 'action');
  const answers = chosen.filter((id) => said.some((item) => item.id === id));
  const setText = (next: string) => {
    typed.current = next;
    setTextState(next);
  };
  const base = useRef('');
  const dictation = useDictation(locale(), (spoken) => {
    const head = base.current.trimEnd();
    setText((head && spoken.trim() ? `${head} ${spoken.trim()}` : head || spoken.trim()).slice(0, MAX_NARRATION_LENGTH));
  });
  // A text of the scenario the GM chose to tell comes into the box, to be changed before it is told.
  useEffect(() => {
    const take = (event: Event) => {
      const words = (event as CustomEvent<string>).detail;
      const head = typed.current.trimEnd();
      setText((head ? `${head}\n\n${words}` : words).slice(0, MAX_NARRATION_LENGTH));
    };
    window.addEventListener(GM_DRAFT_EVENT, take);
    return () => window.removeEventListener(GM_DRAFT_EVENT, take);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const connected = game.status === 'open';
  const offered = options.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, MOST_OPTIONS);
  const words = text.trim();
  const canSend = connected && (words.length > 0 || offered.length > 0);

  const submit = () => {
    if (!canSend) return;
    // In a fight the players choose from the game's own controls.
    if (!gm.narrate(words, game.combat === null && offering ? offered : undefined, answers)) return;
    dictation.drop();
    setText('');
    setOptions('');
    setOffering(false);
    setChosen([]);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };
  const toggleDictation = () => {
    if (dictation.listening) return dictation.stop();
    base.current = text;
    dictation.start();
  };

  return (
    <form
      className={`composer gm-composer${game.combat ? ' composer-inline' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor="gm-narration" className="visually-hidden">
        {t('Anlatım')}
      </label>
      {said.length > 1 && (
        <div className="gm-answers" role="group" aria-label={t('Bu cevap kime?')}>
          <span className="hint">{t('Bu cevap kime? Seçmezsen hepsi yanıtlanmış sayılır.')}</span>
          <span className="cc-chips">
            {said.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`cc-chip${answers.includes(item.id) ? ' picked' : ''}`}
                aria-pressed={answers.includes(item.id)}
                title={item.text}
                onClick={() => setChosen(answers.includes(item.id) ? answers.filter((id) => id !== item.id) : [...answers, item.id])}
              >
                <b>{game.party.find((member) => member.id === item.characterId)?.name ?? item.actor}</b> <span className="gm-said">{item.text}</span>
              </button>
            ))}
          </span>
        </div>
      )}
      <textarea
        id="gm-narration"
        ref={box}
        rows={game.combat ? 1 : 3}
        enterKeyHint="send"
        value={text}
        maxLength={MAX_NARRATION_LENGTH}
        placeholder={game.combat ? t('Ne oluyor?') : t('Ne oluyor? Anlat; konuşarak anlatıyorsan boş bırakabilirsin.')}
        disabled={!connected}
        onChange={(event) => {
          dictation.drop();
          setText(event.target.value);
          if (event.target.value.trim()) gm.typing();
        }}
        onKeyDown={onKeyDown}
      />
      {offering && game.combat === null && (
        <textarea
          className="gm-options"
          rows={3}
          value={options}
          aria-label={t('Oyunculara öneriler')}
          placeholder={t('Her satıra bir öneri. “{name}: Kapıyı dinle” yazarsan yalnız onun oyuncusu görür', { name: game.party[0]?.name ?? 'Lira' })}
          onChange={(event) => setOptions(event.target.value)}
        />
      )}
      {dictation.error && (
        <p className="dictation-error" role="alert">
          {dictation.error}
        </p>
      )}
      <div className="composer-row">
        <span className={`hint${dictation.listening ? ' hint-live' : ''}`}>
          {dictation.listening ? t('Dinliyorum… Bitirince mikrofona tekrar bas.') : text.length > MAX_NARRATION_LENGTH * 0.8 ? `${text.length}/${MAX_NARRATION_LENGTH}` : t('Enter gönderir, Shift+Enter satır atlar')}
        </span>
        <div className="composer-buttons">
          {game.combat === null && (
            <button type="button" className="ghost small" aria-pressed={offering} onClick={() => setOffering((on) => !on)}>
              {t('Öneri ekle')}
            </button>
          )}
          <button
            type="button"
            className={`ghost mic${dictation.listening ? ' mic-on' : ''}`}
            disabled={!dictation.supported || (!connected && !dictation.listening)}
            aria-pressed={dictation.listening}
            aria-label={dictation.listening ? t('Dinlemeyi durdur') : t('Sesle yaz')}
            onClick={toggleDictation}
          >
            <Icon name="microphone" />
          </button>
          <button type="submit" disabled={!canSend}>
            {t('Anlat')}
          </button>
        </div>
      </div>
    </form>
  );
}
