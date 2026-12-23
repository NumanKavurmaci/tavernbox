import { useState } from 'react';
import { t } from '../i18n.ts';
import { sceneImage } from '../scenes.ts';
import type { GuideSpell } from './api.ts';
import { guideHref } from './route.ts';
import { SpellArt } from './SpellArt.tsx';
import { SpellCard } from './SpellCard.tsx';
import { nameHas } from './spells.ts';

const SHOWN = 12;
/** Spells of different schools, for the picture on the card of the section. */
const SAMPLE = ['fireball', 'shield', 'animate-dead', 'misty-step', 'polymorph'];

export function Home({ spells }: { spells: readonly GuideSpell[] }) {
  const [typed, setTyped] = useState('');
  const found = typed.trim() ? spells.filter((spell) => nameHas(spell.name, typed)) : null;
  const picture = sceneImage('archive');
  return (
    <>
      <section className="guide-hero" style={picture ? { backgroundImage: `url("${picture}")` } : undefined}>
        <div className="guide-hero-card">
          <h1>{t('Oyunda neler var?')}</h1>
          <p>{t('Tavernbox masasında kullanabileceğin her şey, ne işe yaradığıyla birlikte burada.')}</p>
          <input type="search" value={typed} placeholder={t('Rehberde ara: Fireball, Shield…')} aria-label={t('Rehberde ara')} onChange={(event) => setTyped(event.target.value)} />
        </div>
      </section>
      {found ? (
        <section aria-live="polite">
          <h2>{found.length > 0 ? t('{n} sonuç', { n: found.length }) : t('“{typed}” bulunamadı', { typed: typed.trim() })}</h2>
          <div className="guide-cards">
            {found.slice(0, SHOWN).map((spell) => (
              <SpellCard key={spell.index} spell={spell} />
            ))}
          </div>
          {found.length > SHOWN && (
            <p>
              <a href={guideHref(['spells'], { q: typed.trim() })}>{t('Hepsini göster')}</a>
            </p>
          )}
        </section>
      ) : (
        <section>
          <a className="guide-section" href={guideHref(['spells'])}>
            <span className="guide-section-art">
              {spells
                .filter(({ index }) => SAMPLE.includes(index))
                .map((spell) => (
                  <SpellArt key={spell.index} spell={spell} />
                ))}
            </span>
            <strong>Spells</strong>
            <span>{t('{n} büyü. Class, seviye ve school’a göre süz, her birinin ne yaptığını oku.', { n: spells.length })}</span>
          </a>
          <p className="hint">{t('Class’lar, eşyalar ve diğer bölümler hazırlanıyor.')}</p>
        </section>
      )}
    </>
  );
}
