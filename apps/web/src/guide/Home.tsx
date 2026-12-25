import { useState } from 'react';
import { classIcon, Icon } from '../components/Icon.tsx';
import { featureIcon } from '../featureIcons.ts';
import type { IconName } from '../iconPaths.ts';
import { t } from '../i18n.ts';
import { originIcon } from '../originIcons.ts';
import { sceneImage } from '../scenes.ts';
import { subclassIcon } from '../subclassIcons.ts';
import type { GuideData } from './api.ts';
import { monsterPicture } from './art.ts';
import { EmblemCard } from './EmblemCard.tsx';
import { ItemCard } from './ItemList.tsx';
import { guideHref } from './route.ts';
import { SECTIONS } from './sections.ts';
import { SpellCard } from './SpellCard.tsx';
import { nameHas, spellHas } from './spellNames.ts';

const SHOWN = 12;

/** The pictures on the card of each section. */
const SAMPLES: Readonly<Record<string, readonly IconName[]>> = {
  'how-to-play': ['rolling-dices', 'open-book', 'adventurer', 'sword-array', 'crown'],
  classes: ['fighter', 'wizard', 'cleric', 'rogue', 'druid'],
  species: ['dragon-head', 'dwarf-face', 'woman-elf-face', 'orc-head', 'imp'],
  backgrounds: ['prayer', 'robber', 'farmer', 'anchor', 'crown'],
  feats: ['bullseye', 'swordman', 'muscle-up', 'healing', 'magic-swirl'],
  spells: ['fireball', 'magic-shield', 'crystal-ball', 'flame-spin', 'candle-flame'],
  items: ['sword-array', 'round-shield', 'ring', 'cloak', 'gem-pendant'],
  monsters: ['wolf-head', 'spider-face', 'giant', 'horned-skull', 'raise-skeleton'],
  rules: ['rolling-dices', 'open-book', 'poison-bottle', 'night-sleep', 'skills'],
};

/** What a search finds besides spells and items, which have cards of their own. */
interface Other {
  id: string;
  name: string;
  icon: IconName;
  drawing?: string;
  path: string[];
  kind: string;
}

const others = ({ classes, species, backgrounds, feats, monsters }: GuideData): Other[] => [
  ...classes.flatMap(({ id, name, subclasses }) => [
    { id, name, icon: classIcon(name), path: ['classes', id], kind: t('Sınıf') },
    ...subclasses.map((subclass) => ({ id: subclass.id, name: subclass.name, icon: subclassIcon(subclass.id), path: ['classes', id, subclass.id], kind: t('{name} alt sınıfı', { name }) })),
  ]),
  ...species.map(({ id, name }) => ({ id, name, icon: originIcon(id), path: ['species', id], kind: t('Irk') })),
  ...backgrounds.map(({ id, name }) => ({ id, name, icon: originIcon(id), path: ['backgrounds', id], kind: t('Geçmiş') })),
  ...feats.map(({ index, name }) => ({ id: index, name, icon: featureIcon(index), path: ['feats', index], kind: t('Marifet') })),
  ...monsters.map(({ index, name }) => ({ id: index, name, icon: 'raise-skeleton' as const, drawing: monsterPicture(index), path: ['monsters', index], kind: t('Canavar') })),
];

export function Home(data: GuideData) {
  const [typed, setTyped] = useState('');
  const picture = sceneImage('archive');
  return (
    <>
      <section className="guide-hero" style={picture ? { backgroundImage: `url("${picture}")` } : undefined}>
        <div className="guide-hero-card">
          <h1>{t('Oyunda neler var?')}</h1>
          <p>{t('Tavernbox masasında kullanabileceğin her şey, ne işe yaradığıyla birlikte burada.')}</p>
          <a className="guide-start" href={guideHref(['how-to-play'])}>
            {t('İlk kez mi oynuyorsun? Buradan başla')}
          </a>
          <input type="search" value={typed} placeholder={t('Rehberde ara: Fireball, Shield…')} aria-label={t('Rehberde ara')} onChange={(event) => setTyped(event.target.value)} />
        </div>
      </section>
      {typed.trim() ? (
        <Results data={data} typed={typed.trim()} />
      ) : (
        <section className="guide-sections">
          {SECTIONS.map(({ id, title, about }) => (
            <a key={id} className="guide-section" href={guideHref([id])}>
              <span className="guide-section-art">
                {SAMPLES[id]?.map((icon) => (
                  <span key={icon} className="guide-feature-art">
                    <Icon name={icon} />
                  </span>
                ))}
              </span>
              <strong>{title}</strong>
              <span>{about(data)}</span>
            </a>
          ))}
        </section>
      )}
    </>
  );
}

function Results({ data, typed }: { data: GuideData; typed: string }) {
  const named = ({ name }: { name: string }) => nameHas(name, typed);
  const spells = data.spells.filter((spell) => spellHas(spell, typed));
  const items = data.items.filter(named);
  const rest = others(data).filter(named);
  const count = spells.length + items.length + rest.length;
  return (
    <section aria-live="polite">
      <h2>{count > 0 ? t('{n} sonuç', { n: count }) : t('“{typed}” bulunamadı', { typed })}</h2>
      <div className="guide-cards">
        {rest.slice(0, SHOWN).map(({ path, name, icon, drawing, kind, id }) => (
          <EmblemCard key={path.join('/')} href={guideHref(path)} painted={id} icon={icon} drawing={drawing} name={name} text={kind} />
        ))}
        {spells.slice(0, SHOWN).map((spell) => (
          <SpellCard key={`spell ${spell.index}`} spell={spell} />
        ))}
        {items.slice(0, SHOWN).map((item) => (
          <ItemCard key={`item ${item.index}`} item={item} />
        ))}
      </div>
      {spells.length > SHOWN && <a href={guideHref(['spells'], { q: typed })}>{t('Bulunan bütün büyüler')}</a>}
      {items.length > SHOWN && <a href={guideHref(['items'], { q: typed })}>{t('Bulunan bütün eşyalar')}</a>}
    </section>
  );
}
