import { useEffect, useState } from 'react';
import { t, tx } from '../i18n.ts';
import { classPart, type CharacterBuild, type CharacterSheet } from '@dnd/shared';
import { Chips } from '../components/choices.tsx';
import type { GameView } from '../model.ts';
import { useBack } from '../route.ts';
import { loadCreation, type CreationData } from './api.ts';
import { Field, SpellList } from './pickers.tsx';

type SheetClass = NonNullable<CharacterSheet['classes']>[number];

/**
 * Changing the prepared spells of a character that already plays. The server says
 * when that is allowed (after a Long Rest, or one spell after a Short Rest) and
 * checks the new list; this screen only offers the spells it can hold.
 */
export default function PrepareSpells(props: { serverUrl: string; game: GameView; characterId: string; onClose: () => void }) {
  const { game, characterId, onClose } = props;
  useBack(true, onClose);
  const progress = game.party.find((entry) => entry.id === characterId)?.progress;
  // Each class of a character of several prepares spells of its own.
  const preparing = progress?.sheet.classes?.filter((part) => part.spellcasting && (progress.spellChange === null || progress.spellChanges?.some((change) => change.classId === part.classId))) ?? [];
  const [chosen, setChosen] = useState<ClassId | undefined>(preparing[0]?.classId);
  return <PrepareClass key={chosen} {...props} classId={chosen} classes={preparing.length > 1 ? preparing : []} onClass={setChosen} />;
}

type ClassId = CharacterBuild['classId'];

/** The spells of one class; `classId` only for a character of several. */
function PrepareClass(props: {
  serverUrl: string;
  game: GameView;
  characterId: string;
  classId: ClassId | undefined;
  /** The classes to go between, when there is more than one. */
  classes: readonly SheetClass[];
  onClass: (classId: ClassId) => void;
  onClose: () => void;
}) {
  const { serverUrl, game, characterId, classId, classes, onClass, onClose } = props;
  const member = game.party.find((entry) => entry.id === characterId);
  const progress = member?.progress;
  const preparedNow = (progress && (classId ? classPart(progress.build, classId) : progress.build).preparedSpells) ?? [];
  const [data, setData] = useState<CreationData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [before] = useState<readonly string[]>(() => preparedNow);
  const [picked, setPicked] = useState<string[]>(() => [...before]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    loadCreation(serverUrl, controller.signal).then(setData, () => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [serverUrl]);

  // The server answers with a new party that carries the new list.
  const saved = preparedNow.length === picked.length && picked.every((index) => preparedNow.includes(index));
  useEffect(() => {
    if (submitting && saved) onClose();
  }, [submitting, saved, onClose]);
  useEffect(() => {
    if (game.error || game.status !== 'open') setSubmitting(false);
  }, [game.error, game.status]);

  const sheet = progress?.sheet;
  const part = sheet?.classes?.find((one) => one.classId === classId);
  const casting = part ? part.spellcasting : sheet?.spellcasting;
  const head = (
    <div className="cc-head">
      <h1>{tx('Büyüleri hazırla{member}', { member: member ? `: ${member.name}` : '' })}</h1>
      <button type="button" className="ghost" onClick={onClose}>
        {t('Vazgeç')}
      </button>
    </div>
  );
  if (!progress || !sheet || !casting) {
    return (
      <main className="cc">
        {head}
        <p className="notice notice-warn" role="status">
          {t('Bu karakter büyü hazırlamıyor.')}
        </p>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="cc">
        {head}
        <p className={loadFailed ? 'notice notice-warn' : 'cc-hint'} role="status">
          {loadFailed ? t('Sunucudan büyü listesi alınamadı. Sunucu çalışıyor mu?') : t('Büyüler yükleniyor…')}
        </p>
      </main>
    );
  }

  // Class and subclass spells the player never picked are always prepared and are not picked here.
  // One known only as a Ritual is not prepared: a Wizard may still pick it from the spellbook.
  const always = sheet.spells
    .filter((spell) => spell.level > 0 && !spell.ritualOnly && (spell.source === 'class' || spell.source === 'subclass') && (!part || spell.of === part.classId) && !before.includes(spell.index))
    .map((spell) => spell.index);
  const list = data.spells[part?.classId ?? sheet.classId] ?? [];
  const fromBook = sheet.spellbook.length > 0 && (!part || part.classId === 'wizard');
  // A class of several prepares what its own levels reach, whatever slots the character has.
  const slots = part ? (data.classes[part.classId]?.levels[part.level - 1]?.spellSlots ?? []) : (sheet.spellcasting?.slotsMax ?? []);
  const options = list.filter(
    (spell) =>
      !always.includes(spell.index) &&
      (fromBook ? sheet.spellbook.includes(spell.index) : spell.level >= 1 && spell.level <= slots.length),
  );
  const taken = sheet.spells.filter((spell) => spell.source === 'feat').map((spell) => spell.index);
  const change = part ? (progress.spellChanges?.find((one) => one.classId === part.classId)?.how ?? null) : progress.spellChange;
  const swapped = before.filter((index) => !picked.includes(index)).length;
  const tooMany = change === 'one' && swapped > 1;
  const missing = change === null ? 0 : casting.preparedCount - picked.length;
  const unchanged = before.length === picked.length && before.every((index) => picked.includes(index));
  const alwaysNames = sheet.spells.filter((spell) => always.includes(spell.index)).map((spell) => spell.name);

  return (
    <main className="cc">
      {head}
      <div className="cc-main">
        <div className="cc-body">
          {change === null && (
            <p className="notice" role="status">
              {t('Hazır büyüler yalnızca Uzun Dinlenmeden sonra değişir. Liste şu an yalnızca bakmak için.')}
            </p>
          )}
          {classes.length > 0 && (
            <Field title={t('Hangi sınıfın büyüleri?')}>
              <Chips options={classes.map((one) => ({ id: one.classId, name: `${one.className} ${one.level}` }))} value={classId ? [classId] : []} max={1} onChange={([id]) => id && onClass(id as ClassId)} />
            </Field>
          )}
          <Field
            title={t('Hazır büyüler')}
            count={[picked.length, casting.preparedCount]}
            hint={
              <>
                {change === 'one'
                  ? t('Kısa Dinlenmeden sonra yalnızca bir büyüyü değiştirebilirsin.')
                  : fromBook
                    ? t('Büyü kitabındaki büyülerden bugün hazır tutacaklarını seç.')
                    : t('Bugün hazır tutacağın büyüleri seç.')}
                {alwaysNames.length > 0 && t(' Şunlar her zaman hazır, ayrıca seçmen gerekmez: {join}.', { join: alwaysNames.join(', ') })}
              </>
            }
          >
            <SpellList
              spells={options}
              value={picked}
              taken={taken}
              max={casting.preparedCount}
              {...(change === null ? { locked: picked } : {})}
              onChange={change === null ? () => undefined : setPicked}
            />
          </Field>
          {tooMany && (
            <p className="notice notice-warn" role="status">{tx('Şu an yalnızca bir büyü değiştirilebilir; {swapped} büyüyü çıkardın.', { swapped })}</p>
          )}
        </div>
      </div>
      <div className="cc-nav">
        <button type="button" className="ghost" onClick={onClose}>
          {t('Geri')}
        </button>
        {missing > 0 && <p className="cc-missing">{tx('Eksik: {missing} büyü daha seç.', { missing })}</p>}
        <button
          type="button"
          disabled={change === null || unchanged || missing !== 0 || tooMany || submitting || game.status !== 'open' || !game.prepareSpells}
          onClick={() => setSubmitting(game.prepareSpells?.(characterId, picked, classId) ?? false)}
        >
          {submitting ? t('Kaydediliyor…') : t('Büyüleri hazırla')}
        </button>
      </div>
    </main>
  );
}
