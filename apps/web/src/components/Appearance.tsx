import { useEffect, useId, useRef, type ReactNode } from 'react';
import { changeLook, useLook, type Look } from '../appearance.ts';
import { t } from '../i18n.ts';
import { playSound } from '../sound.ts';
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
  row('sound', t('Ses efektleri'), [
    { value: 0, name: t('Kapalı') },
    { value: 40, name: t('Kısık') },
    { value: 100, name: t('Normal') },
  ]),
];

/** How the game looks on this device. A press shows at once, so there is nothing to save. */
export function AppearanceDialog({ tabs, onClose }: { tabs?: ReactNode; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const look = useLook();
  useEffect(() => dialogRef.current?.showModal(), []);
  return (
    <dialog ref={dialogRef} className="table-settings panel" aria-labelledby={titleId} onCancel={onClose}>
      <div className="table-settings-form">
        <h2 id={titleId}>{t('Görünüm')}</h2>
        {tabs}
        <div className="table-settings-body">
          {ROWS.map(({ key, title, options }) => (
            <section key={key} className="cc-field" aria-label={title}>
              <h3>{title}</h3>
              <Chips
                options={options.map(({ value, name }) => ({ id: String(value), name }))}
                value={[String(look[key])]}
                max={1}
                onChange={([id]) => {
                  if (id === undefined) return;
                  changeLook({ [key]: options.find(({ value }) => String(value) === id)!.value });
                  if (key === 'sound') playSound('loot');
                }}
              />
            </section>
          ))}
          <article className="look-sample narration" aria-label={t('Örnek')}>
            <span className="entry-who">GM</span>
            <p>{t('Kapının ardında ışık titriyor. İçeriden alçak sesle söylenen eski bir şarkı geliyor.')}</p>
          </article>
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

export type SettingsTab = 'look' | 'table';

/** The two halves of a table's settings: what is this player's own, and what the whole table shares. */
export function SettingsTabs({ open, onOpen }: { open: SettingsTab; onOpen: (tab: SettingsTab) => void }) {
  return (
    <div className="settings-tabs" role="group" aria-label={t('Ayarlar')}>
      {([['look', t('Görünüm')], ['table', t('Masa ayarları')]] as const).map(([id, name]) => (
        <button key={id} type="button" className={`ghost small${open === id ? ' armed' : ''}`} aria-pressed={open === id} onClick={() => onOpen(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
