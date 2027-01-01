import type { ShownPicture as Picture } from '@dnd/shared';
import { useEffect, useState } from 'react';
import { locale, t } from '../i18n.ts';
import type { GameView } from '../model.ts';
import { sceneImage, sceneTags } from '../scenes.ts';
import { SCENE_NAMES } from './names.ts';
import './gm.css';

const addressOf = (picture: Picture): string | null => (picture.scene ? sceneImage(picture.scene) : (picture.url ?? null));

const ASIDE_KEY = 'tavernbox-picture-aside';
const asideKey = (): string | null => {
  try {
    return sessionStorage.getItem(ASIDE_KEY);
  } catch {
    return null;
  }
};

/**
 * The picture the Game Master has put on the table, over the story for everyone. A player may put it aside for
 * themselves; it comes back when the GM shows another. Only the GM takes it off the table.
 */
export function ShownPicture({ game }: { game: GameView }) {
  const picture = game.shown ?? null;
  // Put aside on this device until the GM shows another: a reload does not bring back what the player closed.
  const key = picture ? JSON.stringify(picture) : '';
  const [aside, setAsideNow] = useState(() => asideKey() === key);
  useEffect(() => setAsideNow(asideKey() === key), [key]);
  const setAside = (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(ASIDE_KEY, key);
      else sessionStorage.removeItem(ASIDE_KEY);
    } catch {
      // No storage: the picture is put aside until the page is loaded again.
    }
    setAsideNow(on);
  };
  const address = picture && addressOf(picture);
  if (!picture || !address || aside) return null;
  return (
    <div className="gm-shown" role="dialog" aria-label={t('GM’in gösterdiği resim')}>
      <figure>
        <img src={address} alt={picture.caption ?? ''} referrerPolicy="no-referrer" />
        {picture.caption && <figcaption>{picture.caption}</figcaption>}
      </figure>
      <div className="gm-form-foot">
        {game.show && (
          <button type="button" className="ghost small" onClick={() => game.show?.(null)}>
            {t('Masadan kaldır')}
          </button>
        )}
        <button type="button" className="small" onClick={() => setAside(true)}>
          {t('Kapat')}
        </button>
      </div>
    </div>
  );
}

const sceneName = (tag: string): string => SCENE_NAMES[tag] ?? tag.replaceAll('-', ' ');
const scenes = sceneTags()
  .map((tag) => [tag, sceneName(tag)] as const)
  .sort(([, a], [, b]) => a.localeCompare(b, locale()));

/** The GM's side of it: choose one of the game's scenes or paste the address of a picture, and show it to everyone. */
export function ShowPicture({ game }: { game: GameView }) {
  const [scene, setScene] = useState('');
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');
  const address = url.trim();
  const valid = address === '' ? scene !== '' : /^https:\/\/[^\s"'<>]+$/.test(address);
  const preview = address === '' ? sceneImage(scene) : valid ? address : null;
  return (
    <section className="gm-block">
      <h3>{t('Masaya resim koy')}</h3>
      <label className="gm-field">
        <span>{t('Oyunun sahnelerinden')}</span>
        <select value={scene} onChange={(event) => setScene(event.target.value)} disabled={address !== ''}>
          <option value="">{t('Seç')}</option>
          {scenes.map(([tag, name]) => (
            <option key={tag} value={tag}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label className="gm-field">
        <span>{t('Ya da internetteki bir resmin adresi (https)')}</span>
        <input type="url" value={url} maxLength={500} placeholder="https://" onChange={(event) => setUrl(event.target.value)} />
      </label>
      {address !== '' && !valid && <p className="hint">{t('Adres https:// ile başlamalı.')}</p>}
      {address !== '' && valid && <p className="hint">{t('Bu resim oyuncuların tarayıcısında o siteden yüklenir.')}</p>}
      <label className="gm-field">
        <span>{t('Altına yazı (isteğe bağlı)')}</span>
        <input value={caption} maxLength={200} onChange={(event) => setCaption(event.target.value)} />
      </label>
      {preview && <img className="gm-shown-preview" src={preview} alt="" referrerPolicy="no-referrer" />}
      <div className="gm-form-foot">
        {game.shown && (
          <button type="button" className="ghost small" onClick={() => game.show?.(null)}>
            {t('Masadan kaldır')}
          </button>
        )}
        <button
          type="button"
          className="small"
          disabled={!valid || game.status !== 'open'}
          onClick={() => game.show?.({ ...(address !== '' ? { url: address } : { scene }), ...(caption.trim() ? { caption: caption.trim() } : {}) })}
        >
          {t('Herkese göster')}
        </button>
      </div>
    </section>
  );
}
