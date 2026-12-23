import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { guideSpells, type GuideSpell } from './api.ts';
import { Credits } from './Credits.tsx';
import { Home } from './Home.tsx';
import { guideHref, useGuidePlace, type GuidePlace } from './route.ts';
import { SpellList } from './SpellList.tsx';
import { SpellPage } from './SpellPage.tsx';
import './guide.css';

/** The guide to what the game holds, at /guide. It needs the server but no account. */
export function Guide() {
  const scroller = useRef<HTMLDivElement>(null);
  const { place, filter, onClick } = useGuidePlace(scroller);
  const { spells, failed, retry } = useSpells();
  const [section] = place.parts;
  return (
    <div className="guide" ref={scroller} onClick={onClick}>
      <header className="guide-head">
        <a className="guide-brand" href={guideHref()}>
          {t('Tavernbox Rehberi')}
        </a>
        <nav aria-label={t('Rehber bölümleri')}>
          <a href={guideHref(['spells'])} aria-current={section === 'spells' ? 'page' : undefined}>
            Spells
          </a>
        </nav>
        <a className="guide-game" href={gameHref()}>
          {t('Oyuna git')}
        </a>
      </header>
      <main>
        {spells ? (
          <Page place={place} spells={spells} filter={filter} />
        ) : failed ? (
          <div className="notice notice-warn guide-problem" role="alert">
            <p>{t('Rehber yüklenemedi. Oyunun sunucusu kapalı olabilir.')}</p>
            <button type="button" className="ghost small" onClick={retry}>
              {t('Yeniden dene')}
            </button>
          </div>
        ) : (
          <p className="hint">{t('Yükleniyor…')}</p>
        )}
      </main>
      <footer className="guide-foot">
        <a href={guideHref(['credits'])}>{t('Görsellerin kaynakları')}</a>
      </footer>
    </div>
  );
}

/** The game's own front door, on the same server. */
function gameHref(): string {
  const server = new URLSearchParams(window.location.search).get('server');
  return server ? `/?${new URLSearchParams({ server }).toString()}` : '/';
}

function useSpells() {
  const [spells, setSpells] = useState<GuideSpell[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    guideSpells().then(setSpells, () => setFailed(true));
  };
  useEffect(load, []);
  return { spells, failed, retry: load };
}

function Page({ place, spells, filter }: { place: GuidePlace; spells: readonly GuideSpell[]; filter: (href: string) => void }) {
  const [section, index, ...rest] = place.parts;
  const spell = section === 'spells' && spells.find((entry) => entry.index === index);
  const [title, page]: [string, ReactNode] =
    rest.length > 0
      ? [t('Sayfa yok'), <Missing key="missing" />]
      : !section
        ? [t('Rehber'), <Home key="home" spells={spells} />]
        : section === 'credits' && !index
          ? [t('Görsellerin kaynakları'), <Credits key="credits" spells={spells} />]
          : section === 'spells' && !index
            ? ['Spells', <SpellList key="spells" spells={spells} search={place.search} filter={filter} />]
            : spell
              ? [spell.name, <SpellPage key={spell.index} spell={spell} />]
              : [t('Sayfa yok'), <Missing key="missing" />];
  useEffect(() => {
    document.title = `${title} · Tavernbox`;
  }, [title]);
  return page;
}

function Missing() {
  return (
    <div className="guide-missing">
      <h1>{t('Rehberde böyle bir sayfa yok')}</h1>
      <p>
        <a href={guideHref()}>{t('Rehberin ana sayfasına dön')}</a>
      </p>
    </div>
  );
}
