import { useState } from 'react';
import { t } from '../i18n.ts';
import type { GameView } from '../model.ts';

/**
 * Handing the Game Master's seat to another member or to the AI. It stands inside the table's settings too, so it
 * is no form of its own.
 */
export function SeatHandover({ game }: { game: GameView }) {
  const [to, setTo] = useState('');
  const [summary, setSummary] = useState('');
  const others = (game.members ?? []).filter((member) => member !== game.gmName);
  const { seatGm } = game;
  if (!seatGm) return null;
  return (
    <div className="gm-form gm-seat">
      <h3>{t('GM koltuğunu devret')}</h3>
      <p className="hint">{t('Masa kuralları ve senaryo seçimi de yeni GM’e geçer. Savaş sürerken devredilmez.')}</p>
      <label className="gm-field">
        <span>{t('Yeni GM')}</span>
        <select value={to} onChange={(event) => setTo(event.target.value)}>
          <option value="">{t('Seç')}</option>
          {others.map((member) => (
            <option key={member} value={member}>
              {member}
            </option>
          ))}
          {game.gmName !== undefined && <option value=":ai">{t('Yapay zekâ')}</option>}
        </select>
      </label>
      <label className="gm-field">
        <span>{t('Şimdiye kadar ne oldu?')}</span>
        <textarea rows={4} maxLength={4000} value={summary} placeholder={t('Konuşarak anlattıklarını kısaca yaz; yeni GM yalnız günlükte yazanı bilir.')} onChange={(event) => setSummary(event.target.value)} />
      </label>
      <div className="gm-form-foot">
        <button
          type="button"
          disabled={!to || game.combat !== null}
          onClick={() => {
            seatGm(to === ':ai' ? 'ai' : { username: to }, summary.trim() || undefined);
            setTo('');
            setSummary('');
          }}
        >
          {t('Devret')}
        </button>
      </div>
    </div>
  );
}
