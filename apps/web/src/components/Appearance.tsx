import { useEffect, useId, useRef, type ReactNode } from 'react';
import { changeLook, useLook, type Look } from '../appearance.ts';
import { t } from '../i18n.ts';
import { trySound } from '../sound.ts';
import { Chips } from './choices.tsx';

interface Row<K extends keyof Look = keyof Look> {
  key: K;
  title: string;
  options: ReadonlyArray<{ value: Look[K]; name: string }>;
}
const row = <K extends keyof Look>(key: K, title: string, options: Row<K>['options']) => ({ key, title, options }) as unknown as Row;

const ROWS: readonly Row[] = [
  row('theme', t('Renkler'), [
    { value: 'night', name: t('Gece') },
    { value: 'day', name: t('Gündüz') },
    { value: 'device', name: t('Cihazım nasılsa') },
  ]),
  row('text', t('Yazı boyutu'), [
    { value: 90, name: t('Küçük') },
    { value: 100, name: t('Normal') },
    { value: 115, name: t('Büyük') },
    { value: 130, name: t('Çok büyük') },
  ]),
  row('story', t('Hikâye yazısı'), [
    { value: 100, name: t('Normal') },
    { value: 115, name: t('Büyük') },
    { value: 130, name: t('Çok büyük') },
    { value: 150, name: t('En büyük') },
  ]),
  row('creatures', t('Yaratık görselleri'), [
    { value: 'on', name: t('Göster') },
    { value: 'off', name: t('Gösterme, ikon yeter') },
  ]),
  row('fightDice', t('Savaşta zar ekranı'), [
    { value: 'show', name: t('Çıksın, zarı ben atayım') },
    { value: 'hide', name: t('Çıkmasın, zar kendi atılsın') },
  ]),
  row('endTurn', t('Turu kendiliğinden bitir'), [
    { value: 'press', name: t('Kapalı') },
    { value: 'auto', name: t('Açık') },
  ]),
];

const CALM_ROWS: readonly Row[] = [
  row('lights', t('Işık ve hareket'), [
    { value: 'full', name: t('Olduğu gibi') },
    { value: 'soft', name: t('Yumuşak') },
    { value: 'off', name: t('Kapalı') },
  ]),
  row('sounds', t('Ani ve sert sesler'), [
    { value: 'full', name: t('Olduğu gibi') },
    { value: 'soft', name: t('Yumuşat') },
  ]),
];

/** What each of them does, under its choices. */
const HINTS: Readonly<Partial<Record<keyof Look, string>>> = {
  endTurn: t('Açıkken Aksiyon, Bonus Aksiyon ve hareketin bitip yapacak bir şey kalmayınca “Turu bitir” 3 saniye sonra kendiliğinden basılır. İstersen geri sayımı durdurursun.'),
  lights: t('Yumuşak: parlama, titreme ve yanıp sönme olmaz, büyüler yavaşça belirip söner. Kapalı: hiçbir animasyon oynamaz, olanlar yazıyla ve sayıyla görünür.'),
  sounds: t('Yumuşatınca sesler birden patlamaz, tiz sesler ve çatırtılar kısılır. Tamamen kapatmak ya da düzeyleri ayarlamak için Ses sekmesine bak.'),
};

function Rows({ rows, onPick }: { rows: readonly Row[]; onPick?: (key: keyof Look) => void }) {
  const look = useLook();
  return rows.map(({ key, title, options }) => (
    <section key={key} className="cc-field" aria-label={title}>
      <h3>{title}</h3>
      <Chips
        options={options.map(({ value, name }) => ({ id: String(value), name }))}
        value={[String(look[key])]}
        max={1}
        onChange={([id]) => {
          if (id === undefined) return;
          changeLook({ [key]: options.find(({ value }) => String(value) === id)!.value });
          onPick?.(key);
        }}
      />
      {HINTS[key] && <p className="cc-hint">{HINTS[key]}</p>}
    </section>
  ));
}

/** One tab of what this device keeps for itself. A press counts at once, so there is nothing to save. */
export function DeviceSettings({ title, tabs, onClose, children }: { title: string; tabs?: ReactNode; onClose: () => void; children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialogRef.current?.showModal(), []);
  return (
    <dialog ref={dialogRef} className="table-settings panel" aria-labelledby={titleId} onCancel={onClose}>
      <div className="table-settings-form">
        <h2 id={titleId}>{title}</h2>
        {tabs}
        <div className="table-settings-body">
          {children}
          <p className="cc-hint">{t('Bu seçimler yalnız bu cihazda geçerlidir.')}</p>
        </div>
        <div className="table-settings-foot">
          <button type="button" onClick={onClose}>
            {t('Tamam')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** How the game looks on this device. */
export function AppearanceDialog({ tabs, onClose }: { tabs?: ReactNode; onClose: () => void }) {
  return (
    <DeviceSettings title={t('Görünüm')} tabs={tabs} onClose={onClose}>
      <Rows rows={ROWS} />
      <article className="look-sample narration" aria-label={t('Örnek')}>
        <span className="entry-who">GM</span>
        <p>{t('Kapının ardında ışık titriyor. İçeriden alçak sesle söylenen eski bir şarkı geliyor.')}</p>
      </article>
    </DeviceSettings>
  );
}

/** For players whom flashing lights or sudden sounds hurt. A choice about sounds is heard at once. */
export function CalmDialog({ tabs, onClose }: { tabs?: ReactNode; onClose: () => void }) {
  return (
    <DeviceSettings title={t('Duyarlılık')} tabs={tabs} onClose={onClose}>
      <Rows rows={CALM_ROWS} onPick={(key) => key === 'sounds' && void trySound('flame')} />
    </DeviceSettings>
  );
}

export type SettingsTab = 'look' | 'sound' | 'calm' | 'table';

/** The parts of the settings: what is this player's own and, at a table (`table`), what everyone there shares. */
export function SettingsTabs({ open, table = false, onOpen }: { open: SettingsTab; table?: boolean; onOpen: (tab: SettingsTab) => void }) {
  const names: ReadonlyArray<readonly [SettingsTab, string]> = [['look', t('Görünüm')], ['sound', t('Ses')], ['calm', t('Duyarlılık')], ...(table ? [['table', t('Masa ayarları')] as const] : [])];
  return (
    <div className="settings-tabs" role="group" aria-label={t('Ayarlar')}>
      {names.map(([id, name]) => (
        <button key={id} type="button" className={`ghost small${open === id ? ' armed' : ''}`} aria-pressed={open === id} onClick={() => onOpen(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
