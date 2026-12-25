import { useEffect, useRef, useState } from 'react';
import { locale, t, tx } from '../i18n.ts';
import type { GameView, PartyMember } from '../model.ts';
import { useBack } from '../route.ts';
import { sceneImage } from '../scenes.ts';
import { Chips } from './choices.tsx';

/** A scenario as the server lists it: enough to choose by, nothing that spoils it. */
interface ScenarioCard {
  id: string;
  title: string;
  teaser: string;
  levels: { min: number; max: number };
  estimatedMinutes?: number;
  /** What sort of story it is, the clearest first. */
  kinds?: string[];
  /** The scene tag of the place it opens at. */
  scene?: string;
}

/** The kinds of story by id, in the order the filter lists them. One this table does not know stays off the screen. */
const KINDS: ReadonlyMap<string, string> = new Map([
  ['combat', t('Savaş odaklı')],
  ['action', t('Aksiyon')],
  ['adventure', t('Macera')],
  ['mystery', t('Gizem')],
  ['horror', t('Korku')],
  ['intrigue', t('Entrika')],
  ['exploration', t('Keşif')],
  ['survival', t('Hayatta kalma')],
  ['drama', t('Zor seçimler')],
  ['comedy', t('Komedi')],
  ['family', t('Aile dostu')],
  ['open-world', t('Açık dünya')],
  ['beginner', t('Yeni başlayanlar için')],
]);

interface ScenarioList {
  scenarios: ScenarioCard[];
  /** What everyone knows about the world, as plain text. */
  world: string;
}

function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? t('{hours} saat', { hours }) : '', rest > 0 ? t('{rest} dk', { rest }) : ''].filter(Boolean).join(' ');
}

/** The adventures the table can start, lowest level first. */
export default function Scenarios(props: {
  serverUrl: string;
  game: GameView;
  /** A scenario the table already chose and whose level warning comes back up. */
  warnAbout?: string;
  /** The party goes up to the scenario's first level before it starts. */
  onRaise: (scenarioId: string, level: number) => void;
  onClose: () => void;
}) {
  const { serverUrl, game, warnAbout, onRaise, onClose } = props;
  useBack(true, onClose);
  const [list, setList] = useState<ScenarioList | null>(null);
  const [failed, setFailed] = useState(false);
  /** The start that waits for a second press, because it leaves the scenario in play or gives up a place kept in this one. */
  const [confirming, setConfirming] = useState<{ id: string; resume: boolean } | null>(null);
  /** The scenario that is too high for someone in the party. */
  const [tooHigh, setTooHigh] = useState<string | null>(warnAbout ?? null);
  const [onlySuiting, setOnlySuiting] = useState(false);
  const [kind, setKind] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(new URL('/api/scenarios', serverUrl), { signal: controller.signal })
      .then((response) => (response.ok ? (response.json() as Promise<ScenarioList>) : Promise.reject(new Error(String(response.status)))))
      .then(setList, () => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [serverUrl]);

  const currentId = game.scenarioId;
  const living = game.party.filter((member) => !member.dead);
  const partyLevels = living.map((member) => member.level);
  const lowest = Math.min(...partyLevels);
  const suits = ({ levels }: ScenarioCard) => partyLevels.length > 0 && levels.min <= lowest && lowest <= levels.max;
  const blocked = game.status !== 'open' || game.gmBusy || game.combat !== null;

  const placeIn = (id: string) => game.shelved?.find((kept) => kept.id === id);
  const waits = (id: string, resume: boolean) => confirming?.id === id && confirming.resume === resume;
  /** Only the founder leaves the scenario in play, or gives up a place that is kept. */
  const notMine = (id: string, resume: boolean) => game.founder !== undefined && (currentId !== null || (!resume && placeIn(id) !== undefined));

  const start = (id: string | null, resume = false) => {
    if (id !== null && currentId !== id && (currentId !== null || (!resume && placeIn(id))) && !waits(id, resume)) return setConfirming({ id, resume });
    // Whoever goes back to a scenario has been in it: no warning about its level.
    if (resume) return enter(id, true);
    const scenario = list?.scenarios.find((entry) => entry.id === id);
    if (scenario && lowest < scenario.levels.min) return setTooHigh(scenario.id);
    enter(id);
  };
  const enter = (id: string | null, resume = false) => {
    game.startScenario?.(id, resume);
    onClose();
  };
  const warned = list?.scenarios.find((scenario) => scenario.id === tooHigh);
  const suiting = (list?.scenarios ?? []).filter((scenario) => !onlySuiting || suits(scenario));
  // A kind no scenario in the list has would only empty it.
  const kinds = [...KINDS].filter(([id]) => suiting.some((scenario) => scenario.kinds?.includes(id))).map(([id, name]) => ({ id, name }));
  /** The scenario in play comes first, then those the party can go back to, the one left last first. */
  const rank = ({ id }: ScenarioCard) => {
    const kept = game.shelved?.findIndex((entry) => entry.id === id) ?? -1;
    return id === currentId ? -1 : kept >= 0 ? kept : game.shelved?.length ?? 0;
  };
  const shown = suiting
    .filter((scenario) => kind === null || scenario.kinds?.includes(kind))
    .sort((a, b) => rank(a) - rank(b) || a.levels.min - b.levels.min || a.levels.max - b.levels.max);

  return (
    <main className="cc">
      <div className="cc-head">
        <h1>{t('Senaryolar')}</h1>
        <button type="button" className="ghost" onClick={onClose}>
          {t('Kapat')}
        </button>
      </div>
      <div className="cc-body">
        {!list && (
          <p className={failed ? 'notice notice-warn' : 'cc-hint'} role="status">
            {failed ? t('Sunucudan senaryo listesi alınamadı. Sunucu çalışıyor mu?') : t('Senaryolar yükleniyor…')}
          </p>
        )}
        {list && (
          <>
            <p className="cc-hint">{tx('Bir senaryo başlayınca GM açılış sahnesini anlatır. Karakterler senaryodan senaryoya taşınır, yarıda bıraktığınız senaryoda yeriniz saklanır.{partyLevels}{combat}', { partyLevels: partyLevels.length > 0 && t(' Grubun seviyesi: {min}{max}.', { min: Math.min(...partyLevels), max: Math.max(...partyLevels) > Math.min(...partyLevels) ? `-${Math.max(...partyLevels)}` : '' }), combat: game.combat !== null && t(' Savaş sürerken senaryo değiştirilemez.') })}</p>
            {game.founder !== undefined && currentId !== null && (
              <p className="cc-hint">
                {game.gmName
                  ? t('Oynanan senaryoyu yalnızca GM ({founder}) değiştirebilir.', { founder: game.founder })
                  : t('Oynanan senaryoyu yalnızca partiyi kuran ({founder}) değiştirebilir.', { founder: game.founder })}
              </p>
            )}
            {onlySuiting && (
              <p className="scenario-filter">
                <span>{t('Yalnızca seviyenize uygun senaryolar gösteriliyor.')}</span>
                <button type="button" className="ghost small" onClick={() => setOnlySuiting(false)}>
                  {t('Hepsini göster')}
                </button>
              </p>
            )}
            {kinds.length > 1 && (
              <div className="scenario-kind-filter" role="group" aria-label={t('Türüne göre süz')}>
                <Chips options={kinds} value={kind ? [kind] : []} max={1} onChange={([next]) => setKind(next ?? null)} />
              </div>
            )}
            <div className="cc-pregens">
              {shown.map((scenario) => {
                  const picture = sceneImage(scenario.scene);
                  const kept = scenario.id === currentId ? undefined : placeIn(scenario.id);
                  const waiting = confirming?.id === scenario.id ? confirming : null;
                  return (
                  <article key={scenario.id} className={`cc-pregen panel${scenario.id === currentId ? ' scenario-current' : ''}`}>
                    {picture && <div className="scenario-picture" style={{ backgroundImage: `url("${picture}")` }} aria-hidden="true" />}
                    <div>
                      <h2 className="cc-name">{scenario.title}</h2>
                      <p className="cc-sub">
                        <span>
                          {t('{level}. seviye', { level: `${scenario.levels.min}${scenario.levels.max > scenario.levels.min ? `-${scenario.levels.max}` : ''}` })}
                        </span>
                        {scenario.estimatedMinutes ? t(' · yaklaşık {estimatedMinutes}', { estimatedMinutes: duration(scenario.estimatedMinutes) }) : ''}
                        {scenario.id === currentId ? t(' · şu an oynanıyor') : ''}
                      </p>
                      {kept && (
                        <p className="scenario-kept">
                          {t('Yarıda bıraktınız: {place}, {date}', { place: kept.locationName, date: new Date(kept.leftAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })}
                        </p>
                      )}
                      {suits(scenario) && <p className="scenario-fit">{t('Seviyenize uygun')}</p>}
                    </div>
                    <p className="cc-tagline scenario-teaser">{scenario.teaser}</p>
                    {scenario.kinds && scenario.kinds.length > 0 && (
                      <ul className="scenario-kinds" aria-label={t('Türü')}>
                        {scenario.kinds.map((id) => KINDS.has(id) && <li key={id}>{KINDS.get(id)}</li>)}
                      </ul>
                    )}
                    {/* Whoever may not change the scenario is not shown the buttons for it: the line above says who may. */}
                    <div className="cc-pregen-actions" {...(game.founder !== undefined ? { style: { display: 'none' } } : {})}>
                      {scenario.id === currentId ? (
                        <button type="button" className="ghost" disabled={blocked || game.founder !== undefined} onClick={() => start(null)}>
                          {t('Senaryoyu bırak, serbest oyuna dön')}
                        </button>
                      ) : (
                        <>
                          {kept && (
                            <button type="button" disabled={blocked || notMine(scenario.id, true)} onClick={() => start(scenario.id, true)}>
                              {waits(scenario.id, true) ? t('Eminim, buna dön') : t('Kaldığınız yerden sürdürün')}
                            </button>
                          )}
                          <button type="button" {...(kept ? { className: 'ghost' } : {})} disabled={blocked || notMine(scenario.id, false)} onClick={() => start(scenario.id)}>
                            {waits(scenario.id, false) ? t('Eminim, bunu başlat') : kept ? t('Baştan başlat') : t('Bu senaryoyu başlat')}
                          </button>
                        </>
                      )}
                      {waiting && kept && !waiting.resume && <span className="cc-hint">{t('Bu senaryodaki eski ilerlemeniz silinecek.')}</span>}
                      {waiting && currentId !== null && (
                        <span className="cc-hint">{t('Şu an oynanan senaryoda yeriniz saklanır, sonra oradan sürdürebilirsiniz.')}</span>
                      )}
                    </div>
                  </article>
                  );
                })}
            </div>
            <details className="scenario-world">
              <summary>{t('Bu dünya hakkında herkesin bildikleri')}</summary>
              <p>{list.world}</p>
            </details>
          </>
        )}
      </div>
      {warned && (
        <LevelWarning
          scenario={warned}
          low={living.filter((member) => member.level < warned.levels.min)}
          canRaise={game.raiseParty !== undefined}
          blocked={blocked}
          onEnter={() => enter(warned.id)}
          onRaise={() => {
            game.raiseParty?.(warned.id);
            onRaise(warned.id, warned.levels.min);
          }}
          onBack={() => {
            setTooHigh(null);
            setConfirming(null);
            setOnlySuiting(true);
            setKind(null);
          }}
        />
      )}
    </main>
  );
}

/** Someone's level is below the scenario's: go in anyway, level up first, or pick another one. */
function LevelWarning(props: {
  scenario: ScenarioCard;
  low: readonly PartyMember[];
  canRaise: boolean;
  blocked: boolean;
  onEnter: () => void;
  onRaise: () => void;
  onBack: () => void;
}) {
  const { scenario, low, canRaise, blocked, onEnter, onRaise, onBack } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);
  const { min, max } = scenario.levels;
  return (
    <dialog ref={dialogRef} className="level-warning panel" aria-labelledby="level-warning-title" onCancel={onBack}>
      <h3 id="level-warning-title">{t('Seviyeniz bu senaryo için düşük')}</h3>
      <p>{tx('{title} {min}{max}. seviye karakterler için yazıldı. Düşük kalanlar: {join}.', { title: <strong>{scenario.title}</strong>, min, max: max > min ? `-${max}` : '', join: low.map((member) => `${member.name} (Level ${member.level})`).join(', ') })}</p>
      <div className="level-warning-options">
        <button type="button" className="cc-card" disabled={blocked} onClick={onEnter}>
          <strong>{t('Mevcut seviyende gir')}</strong>
          <span className="cc-desc">{t('Karakterler olduğu gibi kalır. Dövüşler çok daha tehlikeli olur.')}</span>
        </button>
        {canRaise && (
          <button type="button" className="cc-card" disabled={blocked} onClick={onRaise}>
            <strong>{t('Önerilen seviyeye yükselt')}</strong>
            <span className="cc-desc">{tx('{min}. seviye için gereken XP verilir. Seviye seçimlerini yaparsın, macera ondan sonra başlar.', { min })}</span>
          </button>
        )}
        <button type="button" className="cc-card" onClick={onBack}>
          <strong>{t('Uygun senaryolara dön')}</strong>
          <span className="cc-desc">{t('Listede yalnızca seviyenize uygun senaryolar kalır.')}</span>
        </button>
      </div>
    </dialog>
  );
}
