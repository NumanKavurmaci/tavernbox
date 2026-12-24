import { useId, type ReactNode } from 'react';
import { changeLook, isSilent, isWanted, SOUND_KINDS, toggleSound, useLook, type SoundKind } from '../appearance.ts';
import { t } from '../i18n.ts';
import { trySound, trySteps } from '../sound.ts';
import { DeviceSettings } from './Appearance.tsx';
import { Chips } from './choices.tsx';
import { Icon } from './Icon.tsx';

/** Each kind of sound by name, and the one that stands for it when its level is tried. */
const KINDS: Readonly<Record<SoundKind, { name: string; sample: () => Promise<void> }>> = {
  dice: { name: t('Zarlar'), sample: () => trySound('dice') },
  blow: { name: t('Vuruşlar'), sample: () => trySound('hit') },
  spell: { name: t('Büyüler'), sample: () => trySound('flame') },
  step: { name: t('Yürüme'), sample: trySteps },
  event: { name: t('Savaş başı, sonu ve bulunan eşya'), sample: () => trySound('loot') },
};

/** How loud the game is on this device: all of it, and each kind of sound within that. */
export function SoundDialog({ tabs, onClose }: { tabs?: ReactNode; onClose: () => void }) {
  const look = useLook();
  const silent = isSilent(look);
  /** The whole is tried with a kind that can be heard. */
  const heard = SOUND_KINDS.find((kind) => isWanted(look, kind));
  return (
    <DeviceSettings title={t('Ses')} tabs={tabs} onClose={onClose}>
      <section className="cc-field" aria-label={t('Oyun sesleri')}>
        <h3>{t('Oyun sesleri')}</h3>
        <Chips
          options={[
            { id: 'on', name: t('Açık') },
            { id: 'off', name: t('Kapalı') },
          ]}
          value={[silent ? 'off' : 'on']}
          max={1}
          onChange={([id]) => {
            if (id === undefined) return;
            toggleSound();
            if (id === 'on' && heard) void KINDS[heard].sample();
          }}
        />
      </section>
      <section className="cc-field" aria-label={t('Yürüme sesleri')}>
        <h3>{t('Yürüme sesleri')}</h3>
        <Chips
          options={[
            { id: 'on', name: t('Açık') },
            { id: 'off', name: t('Kapalı') },
          ]}
          value={[look.steps]}
          max={1}
          onChange={([id]) => {
            if (id !== 'on' && id !== 'off') return;
            // Coming back from a level of nothing, there has to be something to hear.
            changeLook({ steps: id, ...(id === 'on' && look.mix.step === 0 ? { mix: { ...look.mix, step: 100 } } : {}) });
            if (id === 'on') void trySteps();
          }}
        />
      </section>
      <Level name={t('Genel ses')} value={look.sound} silent={look.muted} {...(heard ? { sample: KINDS[heard].sample } : {})} onChange={(sound) => changeLook({ sound })} />
      <div className="sound-kinds">
        {SOUND_KINDS.map((kind) => (
          <Level key={kind} name={KINDS[kind].name} value={look.mix[kind]} silent={silent || (kind === 'step' && look.steps === 'off')} sample={KINDS[kind].sample} onChange={(value) => changeLook({ mix: { ...look.mix, [kind]: value } })} />
        ))}
      </div>
    </DeviceSettings>
  );
}

function Level({ name, value, silent, sample, onChange }: { name: string; value: number; silent: boolean; sample?: () => Promise<void>; onChange: (value: number) => void }) {
  const id = useId();
  const play = () => void sample?.();
  return (
    <div className="sound-level">
      <label htmlFor={id}>{name}</label>
      <input id={id} type="range" min={0} max={100} step={5} value={value} disabled={silent} aria-valuetext={`%${value}`} onChange={(event) => onChange(Number(event.target.value))} onPointerUp={play} />
      <output htmlFor={id}>{value}</output>
      <button type="button" className="ghost small" disabled={silent || value === 0 || !sample} aria-label={t('Dene: {name}', { name })} onClick={play}>
        {t('Dene')}
      </button>
    </div>
  );
}

/** Off and on with one press, from the bar over the game. */
export function MuteButton() {
  const silent = isSilent(useLook());
  const name = silent ? t('Sesi aç') : t('Sesi kapat');
  return (
    <button type="button" className="ghost player-name mute-button" title={name} aria-label={name} onClick={toggleSound}>
      <Icon name={silent ? 'speaker-off' : 'speaker'} />
    </button>
  );
}
