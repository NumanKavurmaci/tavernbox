import creatureCredits from '../assets/creatures/CREDITS.md?raw';
import { t, tx } from '../i18n.ts';
import type { GuideData } from './api.ts';
import { GAME_ARTISTS, iconCredits } from './art.ts';
import { PAINTED, painting } from './paintings.ts';
import { guideHref } from './route.ts';

const out = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

/** The rows of the table in CREDITS.md: one picture each, its cells apart. */
const CREATURES = creatureCredits
  .split('\n')
  .filter((line) => /^\| [a-z]/.test(line))
  .map((line) => line.split('|').map((cell) => cell.trim()))
  .map(([, index = '', artist = '', licence = '', source = '']) => ({ index, artist, licence, source }));

export function Credits({ spells, items, monsters }: GuideData) {
  const names = Object.fromEntries(
    Object.entries({ spells, items, monsters }).map(([section, entries]) => [section, new Map(entries.map(({ index, name }) => [index, name]))]),
  );
  return (
    <article className="guide-entry">
      <h1>{t('Görsellerin kaynakları')}</h1>
      {PAINTED.length > 0 && (
        <section>
          <h2>{t('Tablolar')}</h2>
          <p>{t('Class, subclass ve species sayfalarındaki tablolar kamu malıdır, Wikimedia Commons’tan alındı.')}</p>
          <ul className="guide-credits">
            {PAINTED.map((id) => {
              const picture = painting(id);
              return (
                picture && (
                  <li key={id}>
                    {out(picture.source, picture.title)} {picture.artist}, {picture.date}
                  </li>
                )
              );
            })}
          </ul>
        </section>
      )}
      <section>
        <h2>{t('Yaratıklar')}</h2>
        <p>{t('Yaratık görselleri The Battle for Wesnoth ve Wikimedia Commons’tan alındı, küçültüldü; bir bölümü kırpıldı ya da yeniden renklendirildi. Her biri kendi lisansıyla kalır.')}</p>
        <ul className="guide-credits">
          {CREATURES.map(({ index, artist, licence, source }) => (
            <li key={index}>
              {out(source, names['monsters']?.get(index) ?? index)} {artist}, {licence}
            </li>
          ))}
        </ul>
      </section>
      <h2>{t('İkonlar')}</h2>
      <p>
        {tx('Rehberdeki ikonlar {site} koleksiyonundan alındı ve {licence} ile lisanslı. Yalnız renkleri değiştirildi, siyah zeminleri çıkarıldı.', {
          site: out('https://game-icons.net', 'game-icons.net'),
          licence: out('https://creativecommons.org/licenses/by/3.0/', 'CC BY 3.0'),
        })}
      </p>
      <p>{t('Oyunun ekranlarında da kullanılan ikonları çizenler: {names}.', { names: GAME_ARTISTS.join(', ') })}</p>
      {iconCredits().map(({ artist, folder, icons }) => (
        <section key={folder}>
          <h3>{artist}</h3>
          <ul className="guide-credits">
            {icons.map(({ icon, section, index }) => (
              <li key={icon}>
                {out(`https://github.com/game-icons/icons/blob/master/${folder}/${icon}.svg`, icon)} {names[section]?.has(index) && <a href={guideHref([section, index])}>{names[section]?.get(index)}</a>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
