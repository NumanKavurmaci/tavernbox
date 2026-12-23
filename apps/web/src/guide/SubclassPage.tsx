import { classIcon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import { termName } from '../labels.ts';
import { subclassIcon } from '../subclassIcons.ts';
import type { GuideClass, GuideSpell, GuideSubclass } from './api.ts';
import { Banner } from './Banner.tsx';
import { Features } from './Features.tsx';
import { guideHref } from './route.ts';
import { SpellCard } from './SpellCard.tsx';
import { useTexts } from './texts.ts';
import { levelName } from './words.ts';

export function SubclassPage({ cls, subclass, spells }: { cls: GuideClass; subclass: GuideSubclass; spells: readonly GuideSpell[] }) {
  const about = useTexts('subclasses');
  const granted = Object.entries(subclass.spells);
  return (
    <article className="guide-entry guide-entry-wide">
      <a className="guide-back" href={guideHref(['classes', cls.id])}>
        {cls.name}
      </a>
      <Banner id={subclass.id} name={subclass.name} icon={subclassIcon(subclass.id)}>
        <p>{about?.[subclass.id]}</p>
      </Banner>
      <section>
        <h2>{t('Seviye seviye özellikler')}</h2>
        <Features levels={subclass.features} subclass={classIcon(cls.name)} />
      </section>
      {granted.length > 0 && (
        <section>
          <h2>{t('Her zaman hazır büyüler')}</h2>
          <p className="hint">{t('Hazırlayabildiğin büyü sayısından düşmezler.')}</p>
          {granted.map(([level, indexes]) => (
            <section key={level} className="guide-level">
              <h3>{levelName(Number(level))}</h3>
              <div className="guide-cards">
                {spells
                  .filter(({ index }) => indexes.includes(index))
                  .map((spell) => (
                    <SpellCard key={spell.index} spell={spell} />
                  ))}
              </div>
            </section>
          ))}
        </section>
      )}
      {subclass.casting && (
        <p>
          <a href={guideHref(['spells'], { class: subclass.casting.list })}>{t('Büyülerini {class} listesinden seçer', { class: termName(subclass.casting.list) })}</a>
        </p>
      )}
    </article>
  );
}
