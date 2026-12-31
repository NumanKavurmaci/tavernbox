import { DEFAULT_TABLE_SETTINGS, type TableSettings, type TableSettingsView } from '@dnd/shared';
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { METHOD_NAMES } from '../labels.ts';
import { Cards, Chips } from './choices.tsx';

/** The settings that take one of a few values; the ability methods are ticked one by one. */
type Single = Exclude<keyof TableSettings, 'abilityMethods'>;
interface Choice<K extends Single = Single> {
  key: K;
  title: string;
  options: ReadonlyArray<{ value: TableSettings[K]; name: string; text: string }>;
}
const choice = <K extends Single>(key: K, title: string, options: Choice<K>['options']) => ({ key, title, options }) as unknown as Choice;

/** What everyone who starts a party is asked. */
const MAIN: readonly Choice[] = [
  choice('defeat', t('Bütün parti yenilirse'), [
    { value: 'rescue', name: t('Biri sizi kurtarır'), text: t('0 Sağlık Puanındakilerin durumu stabil olur, GM birinin sizi nasıl bulduğunu anlatır.') },
    { value: 'deadly', name: t('Karakterler ölebilir'), text: t('Kimse yardıma gelmez. Herkes Ölüm Kurtarma Atışlarını sonuna kadar atar.') },
  ]),
  choice('fallen', t('Karakteri ölen oyuncu oyuna nasıl devam etsin?'), [
    { value: 'both', name: t('İkisi de olsun'), text: t('Oyuncu yeni karakterle diriltme yolu arasında seçer.') },
    { value: 'new-character', name: t('Yeni karakterle katılsın'), text: t('GM yeni karakteri uygun bir anda hikâyeye sokar.') },
    { value: 'quest', name: t('Hikâyede diriltme yolu'), text: t('GM bedeli olan bir yol sunar: tapınak, borç, görev. Oyuncu o zamana kadar bekler.') },
  ]),
  choice('tone', t('Anlatım'), [
    { value: 'normal', name: t('Normal'), text: t('Klasik bir fantastik macera.') },
    { value: 'family', name: t('Aileye uygun'), text: t('Kan ve ağır dehşet yok, ölüm yumuşak anlatılır.') },
    { value: 'dark', name: t('Karanlık'), text: t('Kasvetli ve ürkütücü. Cinsellik ve ayrıntılı işkence yine yok.') },
  ]),
  choice('spellComponents', t('Büyü malzemeleri'), [
    { value: false, name: t('Kapalı'), text: t('Büyüler odak ve malzeme eşyası istemez. Fiyatı olan malzemenin bedeli keseden sayılır.') },
    { value: true, name: t('Açık'), text: t('Malzeme isteyen büyüler için büyü odağı ya da Component Pouch gerekir. Fiyatı olan ya da tükenen malzeme çantada eşya olarak bulunmalıdır, altın yerine geçmez. Savaşta boş bir el de gerekir.') },
  ]),
  choice('gameSpeed', t('Oyun hızı'), [
    { value: 'standard', name: t('Standart'), text: t('Zarlar, vuruşlar ve sesler sırayla oynar, herkes olanı biteni izler.') },
    { value: 'fast', name: t('Süper hız'), text: t('Animasyon ve bekleme yok, sonuç hemen görünür.') },
  ]),
];

const WAITS = t('Bu sürede atılmayan zarı sunucu atar.');
const holds = (limit: number) => t('Bir karakter aynı anda en çok {limit} tane tutabilir.', { limit });
const searches = (tries: number) => t('Parti iki dinlenme arasında {tries} kez eşya arayabilir.', { tries });

const timesXp = (times: string) => t('Kazanılan her XP {times} ile çarpılır.', { times });

const LEVELS: ReadonlyArray<TableSettings['startingLevel']> = ['scenario', ...Array.from({ length: 20 }, (_, index) => index + 1)];

const MORE: readonly Choice[] = [
  choice('startingLevel', t('Başlangıç seviyesi'), LEVELS.map((value) =>
    value === 'scenario'
      ? { value, name: t('Senaryonun önerdiği'), text: t('Yeni karakter, oynanan senaryonun başladığı seviyeye yetecek XP ile gelir. Seviyeleri oyuncusu tek tek atlar.') }
      : { value, name: String(value), text: value === 1 ? t('Yeni karakter 1. seviyeden başlar.') : t('Yeni karakter {level}. seviyeye yetecek XP ile gelir. Seviyeleri oyuncusu tek tek atlar.', { level: value }) },
  )),
  choice('voices', t('Yaratık sesleri'), [
    { value: 'speech', name: t('Konuşma ve sesler'), text: t('Savaşta konuşabilen düşmanlar laf atar, ötekiler hırlar ve kükrer. Sözler akışta ve haritada görünür.') },
    { value: 'sounds', name: t('Yalnız sesler'), text: t('Düşmanlar konuşmaz; yalnız kükreme, inleme ve ölüm çığlığı duyulur.') },
    { value: 'off', name: t('Kapalı'), text: t('Düşmanlar savaşta ses çıkarmaz. Ölümleri akışta yine anlatılır.') },
  ]),
  choice('playerRolls', t('Oyuncuların attığı zarlar'), [
    { value: 'all', name: t('Hepsi'), text: t('Saldırı, Kurtarma Atışı, Kabiliyet Denemesi, Öncelik ve Ölüm Kurtarma Atışı zarlarını oyuncu atar.') },
    { value: 'saves-and-checks', name: t('Kurtarma Atışı ve Deneme'), text: t('Saldırı, Öncelik ve Ölüm Kurtarma Atışı zarlarını sunucu atar.') },
    { value: 'none', name: t('Hiçbiri'), text: t('Bütün zarları sunucu hemen atar.') },
  ]),
  choice('rollTimeoutSeconds', t('Zar bekleme süresi'), [
    { value: 120, name: t('2 dakika'), text: WAITS },
    { value: 60, name: t('1 dakika'), text: WAITS },
    { value: null, name: t('Süresiz'), text: t('Oyun, oyuncu zarını atana kadar bekler. Oyuncunun bağlantısı koparsa zarı sunucu atar.') },
  ]),
  choice('heroicInspirationLimit', 'Heroic Inspiration', [
    { value: 1, name: '1', text: holds(1) },
    { value: 2, name: '2', text: holds(2) },
    { value: 3, name: '3', text: holds(3) },
  ]),
  choice('highGround', t('Yüksekten atış'), [
    { value: true, name: t('Açık'), text: t('Menzilli saldırıda en az 10 ft yukarıdaki Avantaj, aşağıdaki Dezavantaj alır.') },
    { value: false, name: t('Kapalı'), text: t('Yükseklik zarları etkilemez. Siper ve düşme hasarı kalır.') },
  ]),
  choice('sharedTurns', t('Dostların sırası'), [
    { value: false, name: t('Tek tek'), text: t('Herkes Öncelik sırasına göre, kendi turunda oynar.') },
    { value: true, name: t('Ortak'), text: t('Aralarında düşman olmayan karakterler sıra beklemez: turlarını istedikleri sırayla oynar, birbirinin turuna girip çıkabilir. Kitapta olmayan bir kural.') },
  ]),
  choice('unseenFoes', t('Görünmeyen düşmanlar'), [
    { value: 'hidden', name: t('Haritada yok'), text: t('Partiden kimsenin görmediği düşmanın yeri söylenmez.') },
    { value: 'shadow', name: t('Gölge olarak'), text: t('Kimsenin görmediği düşmanın yeri haritada bir gölgeyle belli olur. Kurallar değişmez.') },
  ]),
  choice('finds', t('Eşya arama'), [
    { value: 'normal', name: t('Normal'), text: searches(3) },
    { value: 'few', name: t('Az'), text: searches(1) },
    { value: 'many', name: t('Bol'), text: searches(6) },
  ]),
  choice('xpMultiplier', t('XP çarpanı'), [
    { value: 0.5, name: t('0,5'), text: timesXp(t('0,5')) },
    { value: 1, name: '1', text: t('XP, kural kitabındaki kadar kazanılır.') },
    { value: 1.5, name: t('1,5'), text: timesXp(t('1,5')) },
    { value: 2, name: '2', text: timesXp('2') },
    { value: 3, name: '3', text: timesXp('3') },
  ]),
  choice('controlledLimit', t('Çağrılan yaratıklar'), [
    { value: null, name: t('Sınırsız'), text: t('Bir karakter, büyülerinin izin verdiği kadar yaratık çağırabilir.') },
    { value: 4, name: t('En çok 4'), text: t('Bir karakterin savaşta aynı anda en çok 4 çağrılmış yaratığı olur. Kalabalık savaşlar hızlanır.') },
  ]),
  choice('provisions', t('Yiyecek ve su'), [
    { value: false, name: t('Sayılmaz'), text: t('Partinin her gün yiyip içtiği varsayılır.') },
    { value: true, name: t('Sayılır'), text: t('Her gece yarısı çantadan bir Rations ya da Goodberry yenir, su için Waterskin gerekir. Aç ya da susuz kalan Bitkinlik alabilir.') },
  ]),
  choice('encumbrance', t('Taşıma kapasitesi'), [
    { value: false, name: t('Sayılmaz'), text: t('Eşyaların ağırlığı önemsizdir.') },
    { value: true, name: t('Sayılır'), text: t('Bir karakter en çok Kuvvetinin 15 katı lb taşır (Goliath 30 katı). Sınırı aşacak eşyayı alamaz.') },
  ]),
  choice('longRests', t('Uzun Dinlenme sınırı'), [
    { value: 'daily', name: t('16 saatte bir'), text: t('İki Uzun Dinlenme arasında oyun saatiyle 16 saat geçmelidir.') },
    { value: 'anytime', name: t('Sınırsız'), text: t('Güvenli bir yerdeki parti, savaş dışında istediği an Uzun Dinlenme yapar.') },
  ]),
  choice('attunement', 'Attunement', [
    { value: 'short-rest', name: t('Kısa Dinlenmede'), text: t('Büyülü eşyayla bağ, bir sonraki Kısa Dinlenmede kurulur.') },
    { value: 'anytime', name: t('Hemen'), text: t('Büyülü eşyayla bağ, savaş dışında hemen kurulur.') },
  ]),
  choice('ammunition', t('Cephane'), [
    { value: 'tracked', name: t('Sayılır'), text: t('Her atış çantadan bir ok ya da bolt düşer. Atılanların yarısı savaştan sonra toplanır.') },
    { value: 'free', name: t('Sınırsız'), text: t('Oklar ve bolt’lar bitmez, sayılmaz.') },
  ]),
  choice('abilityRolls', t('4d6 ile Kabiliyet Puanı'), [
    { value: null, name: t('Sınırsız'), text: t('Oyuncu yeni karakterinin puanlarını istediği kadar yeniden atar.') },
    { value: 1, name: t('Tek atış'), text: t('Oyuncu bir kez atar ve gelenle oynar.') },
    { value: 3, name: t('3 atış'), text: t('Oyuncu en çok 3 kez atar, attıklarından birini seçer.') },
  ]),
];

const GM_OPTIONS = [
  { id: 'ai', name: t('Yapay zekâ'), description: t('Hikâyeyi yapay zekâ anlatır, herkes oyuncu olur.') },
  { id: 'player', name: t('Bir oyuncu'), description: t('Hikâyeyi sen anlatırsın. Karakter oynamazsın, masaya 4 oyuncu daha oturabilir. Koltuğu sonra başkasına ya da yapay zekâya devredebilirsin.') },
];
const gmTold = (settings: TableSettings, name: string | null | undefined) => (settings.gm === 'player' ? (name ?? t('Bir oyuncu')) : t('Yapay zekâ'));

/** Asked only where a player is the Game Master. */
const ENEMIES = choice('enemies', t('Düşmanları kim oynar?'), [
  { value: 'gm', name: 'Game Master', text: t('Savaşta sıra düşmana gelince oyun durur, hamleyi GM yapar.') },
  { value: 'server', name: t('Oyun'), text: t('Düşmanları oyun kendisi oynar; GM anlatıma ve kararlara bakar.') },
]);

const EVERY_METHOD = DEFAULT_TABLE_SETTINGS.abilityMethods;
const METHODS = t('Kabiliyet puanı yöntemleri');
const chosen = ({ key, options }: Choice, settings: TableSettings) => options.find(({ value }) => value === settings[key]) ?? options[0]!;

/**
 * What the table decides for itself. Whoever founded the party changes it (`onSave`); the others
 * read the same list.
 */
export function TableSettingsDialog(props: {
  title: string;
  view: TableSettingsView;
  /** A fight is going on, so a change waits for its end. */
  inFight?: boolean;
  /** What the button says; the words of a change to a table there is already, unless told otherwise. */
  action?: string;
  /** Resolves with what went wrong, or with null once it is saved. */
  onSave?: (settings: TableSettings) => Promise<string | null>;
  /** A new table: who its Game Master is, is asked once, here. */
  founding?: boolean;
  /** The player who is the Game Master, where one is. */
  gmName?: string | null;
  /** Handing the Game Master's seat over, for whoever may. */
  seat?: ReactNode;
  /** Leads to this player's own settings, at a table that is being played. */
  tabs?: ReactNode;
  onClose: () => void;
}) {
  const { title, tabs, view, inFight = false, action = t('Kaydet'), founding = false, gmName, seat, onSave, onClose } = props;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialogRef.current?.showModal(), []);
  const saved = view.pending ?? view.current;
  const [settings, setSettings] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<TableSettings>) => setSettings((known) => ({ ...known, ...change }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!onSave) return;
    setSaving(true);
    setProblem(null);
    const wrong = await onSave(settings);
    setSaving(false);
    if (wrong === null) onClose();
    else setProblem(wrong);
  };

  return (
    <dialog ref={dialogRef} className="table-settings panel" aria-labelledby={titleId} onCancel={onClose}>
      <form className="table-settings-form" onSubmit={(event) => void submit(event)}>
        <h2 id={titleId}>{title}</h2>
        {tabs}
        <div className="table-settings-body">
          {(view.pending || (inFight && onSave)) && <p className="notice">{t('Savaş sürüyor. Değişiklikler savaş bitince geçerli olacak.')}</p>}
          {onSave ? (
            <>
              {founding ? (
                <Setting title="Game Master">
                  <Cards options={GM_OPTIONS} value={settings.gm} onChange={(id) => set({ gm: id === 'player' ? 'player' : 'ai' })} />
                </Setting>
              ) : (
                <dl className="table-settings-list">
                  <Told title="Game Master" name={gmTold(saved, gmName)} />
                </dl>
              )}
              {(settings.gm === 'player' ? [ENEMIES, ...MAIN] : MAIN).map((one) => (
                <Setting key={one.key} title={one.title}>
                  <Cards
                    options={one.options.map(({ value, name, text }) => ({ id: String(value), name, description: text }))}
                    value={String(settings[one.key])}
                    onChange={(id) => set({ [one.key]: one.options.find(({ value }) => String(value) === id)!.value })}
                  />
                </Setting>
              ))}
              <details className="more-skills">
                <summary>{t('Gelişmiş')}</summary>
                <div className="table-settings-more">
                  {MORE.map((one) => (
                    <Setting key={one.key} title={one.title} text={chosen(one, settings).text}>
                      <Chips
                        options={one.options.map(({ value, name }) => ({ id: String(value), name }))}
                        value={[String(settings[one.key])]}
                        max={1}
                        // Pressing the picked one again is no change.
                        onChange={([id]) => id !== undefined && set({ [one.key]: one.options.find(({ value }) => String(value) === id)!.value })}
                      />
                    </Setting>
                  ))}
                  <Setting title={METHODS} text={t('Yeni karakter yaratırken yalnız bunlar seçilebilir. En az biri açık kalır.')}>
                    <Chips
                      options={EVERY_METHOD.map((method) => ({ id: method, name: METHOD_NAMES[method] }))}
                      value={settings.abilityMethods}
                      onChange={(next) => next.length > 0 && set({ abilityMethods: EVERY_METHOD.filter((method) => next.includes(method)) })}
                    />
                  </Setting>
                </div>
              </details>
            </>
          ) : (
            <>
              <p className="cc-hint">{saved.gm === 'player' ? t('Bunları yalnız GM değiştirebilir.') : t('Bunları yalnız partiyi kuran değiştirebilir.')}</p>
              <dl className="table-settings-list">
                <Told title="Game Master" name={gmTold(saved, gmName)} />
                {[...(saved.gm === 'player' ? [ENEMIES] : []), ...MAIN, ...MORE].map((one) => {
                  const { name, text } = chosen(one, saved);
                  return <Told key={one.key} title={one.title} name={name} text={text} />;
                })}
                <Told title={METHODS} name={saved.abilityMethods.map((method) => METHOD_NAMES[method]).join(', ')} />
              </dl>
            </>
          )}
          {seat}
        </div>
        {problem && (
          <p className="notice notice-warn" role="alert">
            {problem}
          </p>
        )}
        <div className="table-settings-foot">
          <button type="button" className="ghost" onClick={onClose}>
            {onSave ? t('Vazgeç') : t('Kapat')}
          </button>
          {onSave && (
            <button type="submit" disabled={saving}>
              {action}
            </button>
          )}
        </div>
      </form>
    </dialog>
  );
}

function Setting({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="cc-field">
      <h3>{title}</h3>
      {children}
      {text && <p className="cc-hint">{text}</p>}
    </section>
  );
}

function Told({ title, name, text }: { title: string; name: string; text?: string }) {
  return (
    <div>
      <dt>{title}</dt>
      <dd>
        <strong>{name}</strong>
        {text && <small>{text}</small>}
      </dd>
    </div>
  );
}
