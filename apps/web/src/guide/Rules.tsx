import { t, ruleTermOf } from '../i18n.ts';
import { abilityFullName, termName } from '../labels.ts';
import { useTexts, type TextKind } from './texts.ts';

const same = (name: string): string => name;

const SECTIONS: readonly { id: string; title: string; kind: TextKind; name: (index: string) => string }[] = [
  { id: 'terms', title: t('Temel terimler'), kind: 'terms', name: ruleTermOf },
  { id: 'abilities', title: t('Kabiliyetler'), kind: 'abilities', name: abilityFullName },
  { id: 'skills', title: t('Beceriler'), kind: 'skills', name: termName },
  { id: 'conditions', title: t('Durum Etkileri'), kind: 'conditions', name: termName },
  { id: 'damage-types', title: t('Hasar türleri'), kind: 'damageTypes', name: termName },
  { id: 'weapon-properties', title: t('Silah özellikleri'), kind: 'properties', name: termName },
  { id: 'weapon-mastery', title: t('Silah Ustalığı'), kind: 'masteries', name: termName },
];

/** The words of the rules, each with what it means. */
export function Rules() {
  return (
    <>
      <h1>{t('Kurallar')}</h1>
      <p>{t('Oyunda karşına çıkan terimler ve ne anlama geldikleri.')}</p>
      <nav className="guide-jump" aria-label={t('Bölümler')}>
        {SECTIONS.map(({ id, title }) => (
          <button key={id} type="button" className="ghost small" onClick={() => document.getElementById(id)?.scrollIntoView()}>
            {title}
          </button>
        ))}
      </nav>
      {SECTIONS.map((section) => (
        <RuleSection key={section.id} {...section} />
      ))}
    </>
  );
}

function RuleSection({ id, title, kind, name }: (typeof SECTIONS)[number]) {
  const texts = useTexts(kind);
  return (
    <section id={id}>
      <h2>{title}</h2>
      <dl className="guide-rules">
        {Object.entries(texts ?? {}).map(([index, text]) => (
          <div key={index}>
            <dt>{name(index)}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
