import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { guideData, type GuideData } from './api.ts';
import { ClassList, ClassPage } from './ClassPage.tsx';
import { Credits } from './Credits.tsx';
import { Home } from './Home.tsx';
import { HowToPlay } from './HowToPlay.tsx';
import { ItemList } from './ItemList.tsx';
import { ItemPage } from './ItemPage.tsx';
import { MonsterList } from './MonsterList.tsx';
import { BackgroundList, FeatList, SpeciesList, SpeciesPage } from './Origins.tsx';
import { guideHref, useGuidePlace, type GuidePlace } from './route.ts';
import { Rules } from './Rules.tsx';
import { SECTIONS } from './sections.ts';
import { SpellList } from './SpellList.tsx';
import { SpellPage } from './SpellPage.tsx';
import { SubclassPage } from './SubclassPage.tsx';
import './guide.css';

/** The guide to what the game holds, at /guide. It needs the server but no account. */
export function Guide() {
  const scroller = useRef<HTMLDivElement>(null);
  const { place, filter, onClick } = useGuidePlace(scroller);
  const { data, failed, retry } = useData();
  const [section] = place.parts;
  return (
    <div className="guide" ref={scroller} onClick={onClick}>
      <header className="guide-head">
        <a className="guide-brand" href={guideHref()}>
          {t('Tavernbox Rehberi')}
        </a>
        <nav aria-label={t('Rehber bölümleri')}>
          {SECTIONS.map(({ id, title }) => (
            <a key={id} href={guideHref([id])} aria-current={section === id ? 'page' : undefined}>
              {title}
            </a>
          ))}
        </nav>
        <a className="guide-game" href={gameHref()}>
          {t('Oyuna git')}
        </a>
      </header>
      <main>
        {data ? (
          <Page place={place} data={data} filter={filter} />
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

function useData() {
  const [data, setData] = useState<GuideData | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    guideData().then(setData, () => setFailed(true));
  };
  useEffect(load, []);
  return { data, failed, retry: load };
}

/** The title and the content of an address, or null when the guide has no such page. */
function pageAt({ parts, search }: GuidePlace, data: GuideData, filter: (href: string) => void): [string, ReactNode] | null {
  const { spells, classes, items, species, backgrounds, feats, monsters } = data;
  const [section, index, part, ...rest] = parts;
  if (rest.length > 0) return null;
  if (!section) return [t('Rehber'), <Home key="home" {...data} />];
  if (section === 'credits' && !index) return [t('Görsellerin kaynakları'), <Credits key="credits" {...data} />];
  if (section === 'how-to-play' && !index) return [t('Nasıl oynanır'), <HowToPlay key="how-to-play" />];
  if (section === 'spells' && !part) {
    if (!index) return [t('Büyüler'), <SpellList key="spells" spells={spells} search={search} filter={filter} />];
    const spell = spells.find((entry) => entry.index === index);
    return spell ? [spell.name, <SpellPage key={index} spell={spell} />] : null;
  }
  if (section === 'items' && !part) {
    if (!index) return [t('Eşya listesi'), <ItemList key="items" items={items} search={search} filter={filter} />];
    const item = items.find((entry) => entry.index === index);
    return item ? [item.name, <ItemPage key={index} item={item} spells={spells} />] : null;
  }
  if (section === 'species' && !part) {
    if (!index) return [t('Irklar'), <SpeciesList key="species" species={species} />];
    const own = species.find(({ id }) => id === index);
    return own ? [own.name, <SpeciesPage key={index} species={own} />] : null;
  }
  if (section === 'backgrounds' && !part) return [t('Geçmişler'), <BackgroundList key="backgrounds" backgrounds={backgrounds} feats={feats} open={index} />];
  if (section === 'feats' && !part) return [t('Marifetler'), <FeatList key="feats" feats={feats} open={index} />];
  if (section === 'monsters' && !part) return [t('Canavarlar'), <MonsterList key="monsters" monsters={monsters} search={search} filter={filter} open={index} />];
  if (section === 'rules' && !index) return [t('Kurallar'), <Rules key="rules" />];
  if (section === 'classes') {
    if (!index) return [t('Sınıflar'), <ClassList key="classes" classes={classes} />];
    const cls = classes.find(({ id }) => id === index);
    if (!cls || !part) return cls ? [cls.name, <ClassPage key={index} cls={cls} spells={spells} />] : null;
    const subclass = cls.subclasses.find(({ id }) => id === part);
    return subclass ? [subclass.name, <SubclassPage key={part} cls={cls} subclass={subclass} spells={spells} />] : null;
  }
  return null;
}

function Page({ place, data, filter }: { place: GuidePlace; data: GuideData; filter: (href: string) => void }) {
  const [title, page] = pageAt(place, data, filter) ?? [t('Sayfa yok'), <Missing key="missing" />];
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
