import { t, tx } from '../i18n.ts';
import type { GuideData } from './api.ts';
import { iconCredits } from './art.ts';
import { PAINTED, painting } from './paintings.ts';
import { guideHref } from './route.ts';

const out = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noreferrer">
    {text}
  </a>
);

export function Credits({ spells }: GuideData) {
  const names = new Map(spells.map(({ index, name }) => [index, name]));
  return (
    <article className="guide-entry">
      <h1>{t('Görsellerin kaynakları')}</h1>
      {PAINTED.length > 0 && (
        <section>
          <h2>{t('Tablolar')}</h2>
          <p>{t('Class ve subclass sayfalarındaki tablolar kamu malıdır, Wikimedia Commons’tan alındı.')}</p>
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
      <h2>{t('İkonlar')}</h2>
      <p>
        {tx('Rehberdeki ikonlar {site} koleksiyonundan alındı ve {licence} ile lisanslı. Yalnız renkleri değiştirildi, siyah zeminleri çıkarıldı.', {
          site: out('https://game-icons.net', 'game-icons.net'),
          licence: out('https://creativecommons.org/licenses/by/3.0/', 'CC BY 3.0'),
        })}
      </p>
      {iconCredits('spells').map(({ artist, folder, icons }) => (
        <section key={folder}>
          <h3>{artist}</h3>
          <ul className="guide-credits">
            {icons.map(({ icon, index }) => (
              <li key={index}>
                {out(`https://github.com/game-icons/icons/blob/master/${folder}/${icon}.svg`, icon)} <a href={guideHref(['spells', index])}>{names.get(index)}</a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
