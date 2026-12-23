import { useEffect, useState } from 'react';
import { Chips } from '../components/choices.tsx';
import { t } from '../i18n.ts';
import type { PartyMember } from '../model.ts';
import { loadCreation, type CreationData } from './api.ts';
import { masteryOptions } from './pickers.tsx';
import { describe } from './tr.ts';

/** After a Long Rest: one weapon the character has mastered makes way for another. The server takes the whole list. */
export default function SwapMastery(props: { serverUrl: string; member: PartyMember; onChoose: (weapons: string[]) => void; onClose: () => void }) {
  const { serverUrl, member, onChoose, onClose } = props;
  const [data, setData] = useState<CreationData | null>(null);
  const [failed, setFailed] = useState(false);
  const [leaves, setLeaves] = useState<string | null>(null);
  const [comes, setComes] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    loadCreation(serverUrl, controller.signal).then(setData, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [serverUrl]);

  const build = member.progress?.build;
  const cls = build && data?.classes[build.classId];
  const cancel = (
    <button type="button" className="ghost small" onClick={onClose}>
      {t('Vazgeç')}
    </button>
  );
  if (!data || !cls) {
    return (
      <>
        <p role="status">{failed ? t('Seçenekler yüklenemedi.') : t('Seçenekler yükleniyor…')}</p>
        {cancel}
      </>
    );
  }
  const known = build.weaponMasteries ?? [];
  const weapons = masteryOptions(data, cls);
  const mastery = data.weapons.find((weapon) => weapon.index === comes)?.mastery;
  return (
    <>
      <p>{t('Hangi silahı bırakıyorsun?')}</p>
      <Chips options={weapons.filter(({ id }) => known.includes(id))} value={leaves ? [leaves] : []} max={1} onChange={([id]) => setLeaves(id ?? null)} />
      {leaves && (
        <>
          <p>{t('Yerine hangisini alıyorsun?')}</p>
          {/* The picked one stands alone, so the long list does not push the button away; a second press brings the list back. */}
          <Chips options={weapons.filter(({ id }) => (comes ? id === comes : !known.includes(id)))} value={comes ? [comes] : []} max={1} onChange={([id]) => setComes(id ?? null)} />
        </>
      )}
      {leaves && comes && mastery && <p>{describe.mastery(mastery)}</p>}
      <div className="turn-buttons">
        {leaves && comes && (
          <button type="button" className="small" onClick={() => onChoose(known.map((weapon) => (weapon === leaves ? comes : weapon)))}>
            {t('Silahı değiştir')}
          </button>
        )}
        {cancel}
      </div>
    </>
  );
}
