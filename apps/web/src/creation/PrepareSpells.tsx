import { useEffect, useState } from 'react';
import { t, tx } from '../i18n.ts';
import type { GameView } from '../model.ts';
import { useBack } from '../route.ts';
import { loadCreation, type CreationData } from './api.ts';
import { Field, SpellList } from './pickers.tsx';

/**
 * Changing the prepared spells of a character that already plays. The server says
 * when that is allowed (after a Long Rest, or one spell after a Short Rest) and
 * checks the new list; this screen only offers the spells it can hold.
 */
export default function PrepareSpells(props: { serverUrl: string; game: GameView; characterId: string; onClose: () => void }) {
  const { serverUrl, game, characterId, onClose } = props;
  useBack(true, onClose);
  const member = game.party.find((entry) => entry.id === characterId);
  const progress = member?.progress;
  const [data, setData] = useState<CreationData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [before] = useState<readonly string[]>(() => progress?.build.preparedSpells ?? []);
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
  const now = progress?.build.preparedSpells ?? [];
  const saved = now.length === picked.length && picked.every((index) => now.includes(index));
  useEffect(() => {
    if (submitting && saved) onClose();
  }, [submitting, saved, onClose]);
  useEffect(() => {
    if (game.error || game.status !== 'open') setSubmitting(false);
  }, [game.error, game.status]);

  const sheet = progress?.sheet;
  const casting = sheet?.spellcasting;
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
    .filter((spell) => spell.level > 0 && !spell.ritualOnly && (spell.source === 'class' || spell.source === 'subclass') && !before.includes(spell.index))
    .map((spell) => spell.index);
  const list = data.spells[sheet.classId] ?? [];
  const fromBook = sheet.spellbook.length > 0;
  const options = list.filter(
    (spell) =>
      !always.includes(spell.index) &&
      (fromBook ? sheet.spellbook.includes(spell.index) : spell.level >= 1 && spell.level <= casting.slotsMax.length),
  );
  const taken = sheet.spells.filter((spell) => spell.source === 'feat').map((spell) => spell.index);
  const change = progress.spellChange;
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
              {t('Hazır büyüler yalnızca Long Rest’ten sonra değişir. Liste şu an yalnızca bakmak için.')}
            </p>
          )}
          <Field
            title={t('Hazır büyüler ({picked}/{preparedCount})', { picked: picked.length, preparedCount: casting.preparedCount })}
            hint={
              <>
                {change === 'one'
                  ? t('Short Rest’ten sonra yalnızca bir büyüyü değiştirebilirsin.')
                  : fromBook
                    ? t('Spellbook’undaki büyülerden bugün hazır tutacaklarını seç.')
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
          onClick={() => setSubmitting(game.prepareSpells?.(characterId, picked) ?? false)}
        >
          {submitting ? t('Kaydediliyor…') : t('Büyüleri hazırla')}
        </button>
      </div>
    </main>
  );
}
