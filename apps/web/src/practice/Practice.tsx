import type { PracticeOptions, PracticeSetup } from '@dnd/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { accountApi, ApiError, wentWrong } from '../account/api.ts';
import type { StoredSession } from '../account/session.ts';
import { classIcon, Icon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import type { SeatLoss } from '../useGame.ts';
import { drawFoes, keepSetup, lastSetup, LIGHT_NAMES, LIGHTS, THEME_NAMES, THEMES, worthOf } from './choices.ts';
import './practice.css';

const MOST_HEROES = 4;
/** How many monsters the search shows at a time. */
const FOUND_MOST = 30;

/**
 * Fights for trying the rules out, with no Game Master: the player draws one
 * up here and plays it on the battle screen, against enemies the game plays.
 */
export function Practice(props: {
  serverUrl: string;
  session: StoredSession;
  onSignOut: (reason?: string) => void;
  onLeave: () => void;
  /** The battle screen, with `controls` where the table's message box would be. */
  fight: (controls: ReactNode, onSeatLost: (loss: SeatLoss) => void) => ReactNode;
}) {
  const { serverUrl, session, onSignOut, onLeave, fight } = props;
  const api = useMemo(() => accountApi(serverUrl, session.token), [serverUrl, session]);
  const [options, setOptions] = useState<PracticeOptions | null>(null);
  const [setup, setSetup] = useState<PracticeSetup | null>(null);
  const [stage, setStage] = useState<'setup' | 'starting' | 'fight'>('setup');
  const [error, setError] = useState<string | null>(null);

  const report = useCallback(
    (problem: unknown) => {
      if (problem instanceof ApiError && problem.code === 'auth') onSignOut(problem.message);
      else setError(wentWrong(problem));
    },
    [onSignOut],
  );
  const load = useCallback(() => {
    setError(null);
    api.practice().then((found) => {
      setOptions(found);
      setSetup((known) => known ?? lastSetup(found));
    }, report);
  }, [api, report]);
  useEffect(load, [load]);

  const start = (wanted: PracticeSetup) => {
    keepSetup(wanted);
    setError(null);
    // The battle screen of the last fight goes first: its connection ends with it.
    setStage('starting');
    api.startPractice(wanted).then(
      () => setStage('fight'),
      (problem: unknown) => {
        setStage('setup');
        report(problem);
      },
    );
  };
  const backToSetup = () => {
    setStage('setup');
    load();
  };
  const onSeatLost = useCallback(
    ({ code, message }: SeatLoss) => {
      if (code === 'auth') return onSignOut(message);
      setStage('setup');
      setError(message);
    },
    [onSignOut],
  );

  if (stage === 'fight') {
    return fight(
      <div className="practice-controls">
        {setup && (
          <button type="button" className="ghost small" onClick={() => start(setup)}>
            {t('Aynı dövüşü baştan başlat')}
          </button>
        )}
        <button type="button" className="ghost small" onClick={backToSetup}>
          {t('Dövüşü değiştir')}
        </button>
      </div>,
      onSeatLost,
    );
  }

  return (
    <div className="lobby practice">
      <header className="lobby-head">
        <div>
          <h1>{t('Deneme dövüşü')}</h1>
          <p className="hint">{t('Game Master yok: düşmanları oyun oynatır, kuralları kural motoru işletir. Kahramanların hepsini sen oynarsın. Hiçbir şey kaydedilmez.')}</p>
        </div>
        <button type="button" className="ghost small" onClick={onLeave}>
          {t('Partilerim')}
        </button>
      </header>
      {error && (
        <p className="notice notice-warn lobby-error" role="alert">
          <span>{error}</span>
          {!options && (
            <button type="button" className="ghost small" onClick={load}>
              {t('Yeniden dene')}
            </button>
          )}
        </p>
      )}
      {(!options || !setup || stage === 'starting') && !error && <p className="hint">{t('Yükleniyor…')}</p>}
      {options && setup && stage === 'setup' && (
        <main className="lobby-body">
          {options.running && (
            <p className="notice practice-running">
              <span>{t('Yarım kalan bir deneme dövüşün var.')}</span>
              <button type="button" className="small" onClick={() => setStage('fight')}>
                {t('Dövüşe dön')}
              </button>
            </p>
          )}
          <Heroes options={options} setup={setup} onChange={setSetup} />
          <Foes options={options} setup={setup} onChange={setSetup} />
          <section className="practice-place" aria-label={t('Yer')}>
            <Choice label={t('Zemin')} value={setup.theme} values={THEMES} names={THEME_NAMES} onChange={(theme) => setSetup({ ...setup, theme })} />
            <Choice label={t('Işık')} value={setup.light} values={LIGHTS} names={LIGHT_NAMES} onChange={(light) => setSetup({ ...setup, light })} />
          </section>
          <Start options={options} setup={setup} onStart={() => start(setup)} />
        </main>
      )}
    </div>
  );
}

interface Part {
  options: PracticeOptions;
  setup: PracticeSetup;
  onChange: (setup: PracticeSetup) => void;
}

function Choice<Value extends string>(props: { label: string; value: Value; values: readonly Value[]; names: Readonly<Record<Value, string>>; onChange: (value: Value) => void }) {
  const { label, value, values, names, onChange } = props;
  return (
    <label className="practice-choice">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as Value)}>
        {values.map((one) => (
          <option key={one} value={one}>
            {names[one]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Heroes({ options, setup, onChange }: Part) {
  const { heroes, level } = setup;
  const known = (id: string) => options.heroes.find((hero) => hero.id === id);
  const classes = [...new Set(options.heroes.map(({ className }) => className))].sort();
  const alive = options.characters.filter(({ dead }) => !dead);
  const put = (value: string, index = heroes.length) => {
    const [kind, id] = [value.slice(0, value.indexOf(':')), value.slice(value.indexOf(':') + 1)];
    const next = [...heroes];
    next[index] = kind === 'ready' ? { ready: id } : { character: id };
    onChange({ ...setup, heroes: next });
  };
  const choices = (
    <>
      {alive.length > 0 && (
        <optgroup label={t('Karakterlerim')}>
          {alive.map(({ id, name, className, classLine, level: own }) => (
            <option key={id} value={`character:${id}`}>
              {`${name} · ${classLine ?? `${className} ${own}`}`}
            </option>
          ))}
        </optgroup>
      )}
      {classes.map((className) => (
        <optgroup key={className} label={className}>
          {options.heroes
            .filter((hero) => hero.className === className)
            .map(({ id, subclassName }) => (
              <option key={id} value={`ready:${id}`}>
                {`${className} · ${subclassName}`}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
  return (
    <section aria-labelledby="practice-heroes">
      <h2 id="practice-heroes">{t('Kahramanlar')}</h2>
      <label className="practice-choice practice-level">
        <span>{t('Hazır kahramanların seviyesi: {level}', { level })}</span>
        <input type="range" min={1} max={options.maxLevel} value={level} onChange={(event) => onChange({ ...setup, level: Number(event.target.value) })} />
      </label>
      {level < 3 && <p className="hint">{t('Alt sınıflar 3. seviyede başlar.')}</p>}
      <ul className="lobby-rows">
        {heroes.map((hero, index) => {
          const className = 'ready' in hero ? known(hero.ready)?.className : options.characters.find(({ id }) => id === hero.character)?.className;
          return (
            <li key={index} className="panel">
              <Icon name={classIcon(className ?? '')} className="lobby-icon" />
              <select aria-label={t('{number}. kahraman', { number: index + 1 })} value={'ready' in hero ? `ready:${hero.ready}` : `character:${hero.character}`} onChange={(event) => put(event.target.value, index)}>
                {choices}
              </select>
              <button type="button" className="ghost small" onClick={() => onChange({ ...setup, heroes: heroes.filter((_, other) => other !== index) })}>
                {t('Çıkar')}
              </button>
            </li>
          );
        })}
      </ul>
      {heroes.length < MOST_HEROES && (
        <select className="practice-add" aria-label={t('Kahraman ekle')} value="" onChange={(event) => put(event.target.value)}>
          <option value="" disabled>
            {t('Kahraman ekle')}
          </option>
          {choices}
        </select>
      )}
    </section>
  );
}

/** A Challenge Rating as the books print it. */
const crText = (cr: number): string => ({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' })[cr] ?? String(cr);

function Foes({ options, setup, onChange }: Part) {
  const { monsters } = setup;
  const [sought, setSought] = useState('');
  const total = monsters.reduce((sum, { count }) => sum + count, 0);
  const full = total >= options.maxMonsters;
  const { budget } = worthOf(setup, options);
  const words = sought.trim().toLowerCase();
  const found = words === '' ? [] : options.monsters.filter(({ name, cr }) => name.toLowerCase().includes(words) || `cr ${crText(cr)}` === words);
  const count = (monster: string, by: number) => {
    const now = monsters.find((entry) => entry.monster === monster);
    const next = now ? monsters.map((entry) => (entry === now ? { ...entry, count: entry.count + by } : entry)) : [...monsters, { monster, count: by }];
    onChange({ ...setup, monsters: next.filter((entry) => entry.count > 0) });
  };
  const draw = () => {
    const drawn = drawFoes(options, budget.moderate);
    if (drawn.length > 0) onChange({ ...setup, monsters: drawn });
  };
  return (
    <section aria-labelledby="practice-foes">
      <div className="practice-title">
        <h2 id="practice-foes">{t('Düşmanlar ({total}/{most})', { total, most: options.maxMonsters })}</h2>
        <button type="button" className="ghost small" disabled={setup.heroes.length === 0} onClick={draw}>
          {t('Rastgele, orta zorlukta')}
        </button>
      </div>
      <ul className="lobby-rows">
        {monsters.map(({ monster, count: many }) => {
          const known = options.monsters.find(({ index }) => index === monster);
          const name = known?.name ?? monster;
          return (
            <li key={monster} className="panel">
              <div className="lobby-row-text" lang="en">
                <strong>{name}</strong>
                {known && <small>{`CR ${crText(known.cr)} · ${known.xp} XP`}</small>}
              </div>
              <div className="practice-count">
                <button type="button" className="ghost small" aria-label={t('{name}: bir azalt', { name })} onClick={() => count(monster, -1)}>
                  −
                </button>
                <strong>{many}</strong>
                <button type="button" className="ghost small" aria-label={t('{name}: bir artır', { name })} disabled={full} onClick={() => count(monster, 1)}>
                  +
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <input type="search" value={sought} placeholder={t('Yaratık ara: dragon, wolf ya da CR 5')} aria-label={t('Yaratık ara')} onChange={(event) => setSought(event.target.value)} />
      {words !== '' && found.length === 0 && <p className="hint">{t('Bu adla bir yaratık yok. Adlar İngilizce.')}</p>}
      {found.length > 0 && (
        <div className="practice-found" lang="en">
          {found.slice(0, FOUND_MOST).map(({ index, name, cr }) => (
            <button key={index} type="button" className="ghost small" disabled={full} onClick={() => count(index, 1)}>
              {`+ ${name} · CR ${crText(cr)}`}
            </button>
          ))}
        </div>
      )}
      {found.length > FOUND_MOST && <p className="hint">{t('{count} yaratık daha var, aramayı daralt.', { count: found.length - FOUND_MOST })}</p>}
    </section>
  );
}

function Start({ options, setup, onStart }: Omit<Part, 'onChange'> & { onStart: () => void }) {
  const { budget, xp } = worthOf(setup, options);
  const missing = setup.heroes.length === 0 ? t('En az bir kahraman seç.') : setup.monsters.length === 0 ? t('En az bir düşman seç.') : null;
  const hardness = xp > budget.high ? t('çok zor') : xp > budget.moderate ? t('zor') : xp > budget.low ? t('orta') : t('kolay');
  return (
    <div className="practice-start">
      <button type="button" disabled={missing !== null} onClick={onStart}>
        {t('Dövüşü başlat')}
      </button>
      <span className="hint" role="status">
        {missing ?? t('Zorluk: {hardness} ({xp} XP)', { hardness, xp })}
      </span>
    </div>
  );
}
