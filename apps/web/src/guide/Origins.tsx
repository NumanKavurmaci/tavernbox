import { Icon } from '../components/Icon.tsx';
import { featureIcon } from '../featureIcons.ts';
import type { IconName } from '../iconPaths.ts';
import { t } from '../i18n.ts';
import { abilityFullName, sizeName, termName } from '../labels.ts';
import { originIcon } from '../originIcons.ts';
import type { GuideBackground, GuideFeat, GuideSpecies } from './api.ts';
import { Banner } from './Banner.tsx';
import { EmblemCard } from './EmblemCard.tsx';
import { Entries, Entry } from './Entries.tsx';
import { Facts, type Fact } from './Facts.tsx';
import { FeatureList } from './Features.tsx';
import { guideHref } from './route.ts';
import { useTexts } from './texts.ts';
import { kitText } from './words.ts';

const Emblem = ({ icon }: { icon: IconName }) => (
  <span className="guide-emblem">
    <Icon name={icon} />
  </span>
);

export function SpeciesList({ species }: { species: readonly GuideSpecies[] }) {
  const texts = useTexts('species');
  return (
    <>
      <h1>{t('Irklar')}</h1>
      <div className="guide-cards guide-cards-wide">
        {species.map(({ id, name }) => (
          <EmblemCard key={id} href={guideHref(['species', id])} painted={id} icon={originIcon(id)} name={name} text={texts?.[id]} />
        ))}
      </div>
    </>
  );
}

export function SpeciesPage({ species: { id, name, sizes, speed, darkvision, traits, lineageLabel, lineages } }: { species: GuideSpecies }) {
  const about = useTexts('species');
  const traitTexts = useTexts('traits');
  const lineageTexts = useTexts('lineages');
  const facts: Fact[] = [
    [t('Boy'), sizes.map(sizeName).join(t(' ya da '))],
    [t('Hız'), `${speed} ft`],
    [t('Karanlık Görüş'), darkvision !== undefined && darkvision > 0 && `${darkvision} ft`],
  ];
  return (
    <article className="guide-entry guide-entry-wide">
      <a className="guide-back" href={guideHref(['species'])}>
        {t('Bütün ırklar')}
      </a>
      <Banner id={id} name={name} icon={originIcon(id)}>
        <p>{about?.[id]}</p>
      </Banner>
      <Facts facts={facts} />
      <section className="guide-level">
        <h2>{t('Özellikler')}</h2>
        <FeatureList features={traits.map((trait) => ({ ...trait, icon: featureIcon(trait.index), text: traitTexts?.[trait.index] }))} />
      </section>
      {lineages.length > 0 && (
        <section>
          <h2>{lineageLabel ?? 'Lineage'}</h2>
          <p className="hint">{t('Karakter oluştururken birini seçersin.')}</p>
          <Entries open={undefined}>
            {lineages.map((lineage) => (
              <Entry key={lineage.id} id={lineage.id} open={undefined} art={<Emblem icon={originIcon(lineage.id)} />} name={lineage.name} text={lineageTexts?.[lineage.id]} />
            ))}
          </Entries>
        </section>
      )}
    </article>
  );
}

export function BackgroundList({ backgrounds, feats, open }: { backgrounds: readonly GuideBackground[]; feats: readonly GuideFeat[]; open: string | undefined }) {
  const texts = useTexts('backgrounds');
  return (
    <>
      <h1>{t('Geçmişler')}</h1>
      <Entries open={open}>
        {backgrounds.map(({ id, name, abilities, feat, skills, tool, toolChoice, kit }) => (
          <Entry key={id} id={id} open={open} art={<Emblem icon={originIcon(id)} />} name={name} text={texts?.[id]}>
            <dl className="guide-small-facts">
              <div>
                <dt>{t('Kabiliyetler')}</dt>
                <dd>{abilities.map(abilityFullName).join(', ')}</dd>
              </div>
              <div>
                <dt>{t('Beceriler')}</dt>
                <dd>{skills.map(termName).join(', ')}</dd>
              </div>
              <div>
                <dt>{t('Marifet')}</dt>
                <dd>
                  <a href={guideHref(['feats', feat])}>{feats.find(({ index }) => index === feat)?.name ?? termName(feat)}</a>
                </dd>
              </div>
              <div>
                <dt>{t('Alet')}</dt>
                <dd>{tool ?? t('birini seçersin: {tools}', { tools: (toolChoice ?? []).join(', ') })}</dd>
              </div>
              <div>
                <dt>{t('Eşyalar')}</dt>
                <dd>{[kitText(kit), toolChoice && t('seçtiğin alet')].filter(Boolean).join(', ')}</dd>
              </div>
            </dl>
          </Entry>
        ))}
      </Entries>
    </>
  );
}

const FEAT_TYPES = [
  ['origin', t('Köken Marifetleri')],
  ['general', t('Genel Marifetler')],
  ['fighting-style', t('Dövüş Tarzları')],
] as const;

export function FeatList({ feats, open }: { feats: readonly GuideFeat[]; open: string | undefined }) {
  const texts = useTexts('feats');
  return (
    <>
      <h1>{t('Marifetler')}</h1>
      {FEAT_TYPES.map(([type, title]) => (
        <section key={type}>
          <h2>{title}</h2>
          <Entries open={open}>
            {feats
              .filter((feat) => feat.type === type)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map(({ index, name, minLevel }) => (
                <Entry key={index} id={index} open={open} art={<Emblem icon={featureIcon(index)} />} name={name} kind={minLevel && minLevel > 1 ? t('{n}. seviyeden sonra', { n: minLevel }) : undefined} text={texts?.[index]} />
              ))}
          </Entries>
        </section>
      ))}
    </>
  );
}
