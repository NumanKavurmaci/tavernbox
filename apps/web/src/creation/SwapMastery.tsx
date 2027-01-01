import { classesOf, type CharacterBuild } from '@dnd/shared';
import { useEffect, useState } from 'react';
import { Chips, type Option } from '../components/choices.tsx';
import { RuleText } from '../components/RuleText.tsx';
import { t } from '../i18n.ts';
import { spellLevelName } from '../labels.ts';
import type { PartyMember } from '../model.ts';
import { loadCreation, type ClassOption, type CreationData } from './api.ts';
import { MASTERED_LEVELS, masterable, masteryOptions } from './pickers.tsx';
import { describe } from './tr.ts';

interface Swap {
  leaves: string;
  comes: string;
  done: string;
  /** All that can be on the list. */
  options: (data: CreationData, cls: ClassOption, build: CharacterBuild) => Option[];
  /** Whether one can stand where the other stood. */
  fits?: (options: readonly Option[], comes: string, leaves: string) => boolean;
}

const SWAPS: Readonly<Record<'weaponMasteries' | 'spellMastery', Swap>> = {
  weaponMasteries: {
    leaves: t('Hangi silahı bırakıyorsun?'),
    comes: t('Yerine hangisini alıyorsun?'),
    done: t('Silahı değiştir'),
    options: masteryOptions,
  },
  spellMastery: {
    leaves: t('Hangi büyüyü bırakıyorsun?'),
    comes: t('Yerine hangisini alıyorsun?'),
    done: t('Büyüyü değiştir'),
    options: (data, cls, { spellbook = [] }) =>
      MASTERED_LEVELS.flatMap((level) => masterable(data.spells[cls.id] ?? [], spellbook, level)).map(({ index, name, level }) => ({
        id: index,
        name,
        note: spellLevelName(level),
        description: describe.spell(index),
      })),
    fits: (options, comes, leaves) => noteOf(options, comes) === noteOf(options, leaves),
  },
};

const noteOf = (options: readonly Option[], id: string) => options.find((option) => option.id === id)?.note;

/** After a Long Rest: one weapon or spell the character has mastered makes way for another. The server takes the whole list. */
export default function SwapMastery(props: {
  field: keyof typeof SWAPS;
  serverUrl: string;
  member: PartyMember;
  onChoose: (mastered: string[]) => void;
  onClose: () => void;
}) {
  const { field, serverUrl, member, onChoose, onClose } = props;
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

  const whole = member.progress?.build;
  // Of a character of several classes: a mastered spell is the Wizard's, and the weapons of all of them are one list.
  const parts = whole ? classesOf(whole) : [];
  const build = parts.length > 1 ? parts.find((part) => part[field]?.length) : whole;
  const own = build && data?.classes[build.classId];
  const cls = own && parts.length > 1 ? { ...own, weaponTraining: [...(member.progress?.sheet.weaponTraining ?? [])], meleeMastery: parts.every((part) => !part.weaponMasteries?.length || data?.classes[part.classId]?.meleeMastery) } : own;
  const cancel = (
    <button type="button" className="ghost small" onClick={onClose}>
      {t('Vazgeç')}
    </button>
  );
  if (!data || !build || !cls) {
    return (
      <>
        <p role="status">{failed ? t('Seçenekler yüklenemedi.') : t('Seçenekler yükleniyor…')}</p>
        {cancel}
      </>
    );
  }
  const swap = SWAPS[field];
  const known = parts.flatMap((part) => part[field] ?? []);
  const options = swap.options(data, cls, build);
  const fresh = options.filter(({ id }) => !known.includes(id) && (!leaves || !swap.fits || swap.fits(options, id, leaves)));
  const description = fresh.find(({ id }) => id === comes)?.description;
  const leave = ([id]: string[]) => {
    setLeaves(id ?? null);
    setComes(null);
  };
  return (
    <>
      <p>{swap.leaves}</p>
      <Chips options={options.filter(({ id }) => known.includes(id))} value={leaves ? [leaves] : []} max={1} onChange={leave} />
      {leaves && (
        <>
          <p>{fresh.length > 0 ? swap.comes : t('Yerine geçebilecek başka bir seçenek yok.')}</p>
          {/* The picked one stands alone, so the long list does not push the button away; a second press brings the list back. */}
          <Chips options={fresh.filter(({ id }) => !comes || id === comes)} value={comes ? [comes] : []} max={1} onChange={([id]) => setComes(id ?? null)} />
        </>
      )}
      {description && <p><RuleText text={description} /></p>}
      <div className="turn-buttons">
        {leaves && comes && (
          <button type="button" className="small" onClick={() => onChoose(known.with(known.indexOf(leaves), comes))}>
            {swap.done}
          </button>
        )}
        {cancel}
      </div>
    </>
  );
}
