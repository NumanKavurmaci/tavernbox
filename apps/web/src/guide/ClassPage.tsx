import { classIcon } from '../components/Icon.tsx';
import { t } from '../i18n.ts';
import { abilityFullName, termName } from '../labels.ts';
import { subclassIcon } from '../subclassIcons.ts';
import type { GuideClass, GuideSpell } from './api.ts';
import { Banner } from './Banner.tsx';
import { ClassTable } from './ClassTable.tsx';
import { EmblemCard } from './EmblemCard.tsx';
import { Facts, type Fact } from './Facts.tsx';
import { Features } from './Features.tsx';
import { guideHref } from './route.ts';
import { useTexts } from './texts.ts';
import { kitText, trainingText } from './words.ts';

export function ClassList({ classes }: { classes: readonly GuideClass[] }) {
  const texts = useTexts('classes');
  return (
    <>
      <h1>{t('Sınıflar')}</h1>
      <div className="guide-cards guide-cards-wide">
        {classes.map(({ id, name }) => (
          <EmblemCard key={id} href={guideHref(['classes', id])} painted={id} icon={classIcon(name)} name={name} text={texts?.[id]} />
        ))}
      </div>
    </>
  );
}

export function ClassPage({ cls, spells }: { cls: GuideClass; spells: readonly GuideSpell[] }) {
  const about = useTexts('classes');
  const subclassTexts = useTexts('subclasses');
  const known = spells.filter((spell) => spell.classes.includes(cls.id)).length;
  const facts: Fact[] = [
    [t('Ana kabiliyet'), cls.primaryAbilities.map(abilityFullName).join(cls.primaryAbilityMode === 'any' ? t(' ya da ') : ', ')],
    [t('Sağlık Zarı'), `d${cls.hitDie}`],
    [t('Kurtarma Atışları'), cls.savingThrows.map(abilityFullName).join(', ')],
    [t('Zırh'), cls.armorTraining.map(trainingText).join(', ') || t('Yok')],
    [t('Silah'), cls.weaponTraining.map(trainingText).join(', ')],
    [t('Aletler'), [...cls.tools, cls.toolChoices && t('{n} tane seçersin', { n: cls.toolChoices })].filter(Boolean).join(', ')],
    [t('Beceriler ({n} tane seçersin)', { n: cls.skillChoices.choose }), cls.skillChoices.from.map(termName).join(', ')],
  ];
  return (
    <article className="guide-entry guide-entry-wide">
      <a className="guide-back" href={guideHref(['classes'])}>
        {t('Bütün sınıflar')}
      </a>
      <Banner id={cls.id} name={cls.name} icon={classIcon(cls.name)}>
        <p>{about?.[cls.id]}</p>
      </Banner>
      <Facts facts={facts} />
      <section>
        <h2>{t('Alt sınıflar')}</h2>
        <p className="hint">{t('3. seviyede birini seçersin.')}</p>
        <div className="guide-cards guide-cards-wide">
          {cls.subclasses.map(({ id, name }) => (
            <EmblemCard key={id} href={guideHref(['classes', cls.id, id])} painted={id} icon={subclassIcon(id)} name={name} text={subclassTexts?.[id]} />
          ))}
        </div>
      </section>
      <section>
        <h2>{t('Seviye seviye özellikler')}</h2>
        <Features levels={cls.levels} subclass={classIcon(cls.name)} />
      </section>
      <section>
        <h2>{t('Seviye tablosu')}</h2>
        <ClassTable levels={cls.levels} />
      </section>
      {known > 0 && (
        <p>
          <a href={guideHref(['spells'], { class: cls.id })}>{t('{class} büyülerinin hepsi ({n})', { class: cls.name, n: known })}</a>
        </p>
      )}
      <section>
        <h2>{t('Başlangıç eşyaları')}</h2>
        <p className="hint">{t('Karakter oluştururken birini seçersin.')}</p>
        <ul className="guide-kits">
          {cls.kits.map(kitText).map((kit) => (
            <li key={kit}>{kit}</li>
          ))}
        </ul>
      </section>
    </article>
  );
}
